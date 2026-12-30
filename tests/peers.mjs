// Run with node --test tests/peers.mjs. Load the same code LuCI executes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../luci-theme-deadsec/www/luci-static/resources/view/deadsec/home.js', import.meta.url), 'utf8');
function dashboard(fetch) {
	return new Function('rpc', '_', 'fetch', 'E', source.split('return view.extend')[0] +
		'return { acceptPeer, observe, routersAt, peers, moves, readPeers, unavailable, portList, flow, branch };')(
		{ declare() {} }, text => text, fetch, (tag, attrs, children) => ({ tag, attrs, children }));
}
const ip = '192.0.2.2';
const radio = (id, bytes) => ({ id, freq: 5180, devices: 1, rx: bytes, tx: bytes });
const sample = (...radios) => ({
	name: 'AP', model: 'C20', uptime: 500, load: 0, memory: { total: 64, free: 32 },
	cpu: [1, 2, 3, 4, 5], layout: [], ports: [], radios
});
const topology = (remote, band='5 GHz') => ({
	routers: [{ ip, name: 'AP' }],
	list: [{ mac: 'sample', name: 'Phone', router: remote ? 'AP' : 'Local', remote, band }]
});

test('map packets follow active directions and reverse the counters on radio branches', () => {
	const { flow, branch } = dashboard();
	const radioFlow = speed => branch(null, 0, speed).children[1].attrs.class;
	assert.equal(flow(8, 0), 'flow download');
	assert.equal(flow(0, 8), 'flow upload');
	assert.equal(radioFlow({ rx: 8, tx: 0 }), 'flow upload');
	assert.equal(radioFlow({ rx: 0, tx: 8 }), 'flow download');
	assert.equal(radioFlow({ rx: 8, tx: 8 }), 'flow download upload');
	assert.equal(radioFlow({ rx: 0, tx: 0 }), 'flow');
	assert.equal(radioFlow(undefined), 'flow');
});

test('a returning radio and a reset do not create traffic', () => {
	const d = dashboard();
	d.acceptPeer(ip, sample(radio('a', 100), radio('b', 200)), 1000);
	d.acceptPeer(ip, sample(radio('a', 100)), 10000);
	d.acceptPeer(ip, sample(radio('a', 109), radio('b', 90000000)), 19000);
	assert.deepEqual(d.peers[ip].data.speed, { rx: 8, tx: 8 });
	d.acceptPeer(ip, sample(radio('b', 1)), 28000);
	assert.equal(d.peers[ip].data.speed, undefined);
});

test('invalid or failed polls keep the last good timestamp, recovery starts a new baseline', async t => {
	let response;
	const d = dashboard(async url => {
		assert.equal(url, '//192.0.2.2/cgi-bin/deadsec');
		return response;
	});
	const format = Object.getOwnPropertyDescriptor(String.prototype, 'format');
	Object.defineProperty(String.prototype, 'format', { configurable:true, value(v){return this.replace('%s',v)} });
	t.after(() => { if(format) Object.defineProperty(String.prototype,'format',format); else delete String.prototype.format; });
	d.observe(topology(ip), 'Local');
	const at = Date.now() - 3000;
	d.acceptPeer(ip, sample(), at);
	for (const body of [{}, { ...sample(), layout:[null] }, { ...sample(), radios:[{}] }, null]) {
		response = { ok:true, json:async()=>body };
		await d.readPeers();
		assert.deepEqual(d.peers[ip], {failed:true,seen:at});
	}
	response = { ok:false, json:async()=>sample() };
	await d.readPeers();
	assert.equal(d.peers[ip].failed,true);
	response = { ok:true, json:async()=>sample() };
	await d.readPeers();
	assert.ok(d.peers[ip].data);
	assert.equal(d.peers[ip].data.speed,undefined);
});

test('a wired peer survives loss of radio advertisements and expires after silence', () => {
	const d = dashboard();
	d.observe(topology(ip),'Local',0);
	d.observe({routers:[],list:[]},'Local',30000);
	d.acceptPeer(ip,sample(),90000);
	assert.equal(d.routersAt(150000).length,1);
	d.unavailable(ip);
	assert.equal(d.routersAt(211000).length,0);
	assert.equal(d.peers[ip],undefined);
});

test('history counts changes, skips gaps, and caps memory at 20 entries', () => {
	const d = dashboard();
	const seen = (at, remote, band) => d.observe(topology(remote,band),'Local',at);
	seen(0,null);
	seen(30000,ip);
	seen(60000,ip,'2.4 GHz');
	seen(90000,ip,'2.4 GHz');
	assert.equal(d.moves.length,2);
	assert.equal(d.moves[1].to,'AP · 5 GHz');
	assert.equal(d.moves[0].to,'AP · 2.4 GHz');
	d.observe(null,'Local',120000);
	seen(150000,null);
	seen(300000,ip);
	assert.equal(d.moves.length,2);
	for(let i=1;i<=25;i++) seen(300000+i*30000,i%2?null:ip);
	assert.equal(d.moves.length,20);
	assert.equal(d.moves[0].at,1050000);
});

test('port states come after the C6 switch\'s list of devices, which LuCI reads as ports too', () => {
	const seen = port => ({ port, speed: 0, link: false });
	const layout = [{ num: 0, device: 'eth0' }, { num: 2, role: 'lan', index: 1 }, { num: 3, role: 'lan', index: 2 }, { num: 1, role: 'wan' }];
	const states = [seen(0), seen(1), seen(1), seen(2), seen(2), { port: 0, speed: 1000, link: true }, { port: 1, speed: 1000, link: true }, { port: 2, speed: 100, link: true }, seen(3)];
	assert.deepEqual(dashboard().portList(layout, states).map(p => [p.name, p.link, p.speed]),
		[['LAN 1', true, 100], ['LAN 2', false, 0], ['WAN', true, 1000]]);
});

test('peer links follow the current scheme and the registered Wi-Fi route', () => {
	assert.doesNotMatch(source,/http:\/\//);
	assert.match(source,/open \+ 'network\/wifi'/);
});
