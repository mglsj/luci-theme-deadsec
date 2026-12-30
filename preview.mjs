// Run from the repository root with node preview.mjs. No router or network needed.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';

const read = path => readFileSync('luci-theme-deadsec/' + path, 'utf8');
const asset = path => read('www/luci-static/' + path);
const header = read('usr/share/ucode/luci/template/themes/deadsec/header.ut');
function render() {
	const home = asset('resources/view/deadsec/home.js').split('return view.extend')[0];
	const login = read('usr/share/ucode/luci/template/themes/deadsec/sysauth.ut')
		.split('<main')[1].split('</main>')[0]
		.replace(/{{ striptags.*?}}/, 'Archer-C6').replace(/{{ entityencode.*?}}/, 'root')
		.replace(/{%.*?%}/g, '').replace(/{{ _\('(.*?)'\) }}/g, '$1')
		.replace('method="post"', 'autocomplete="off"')
		.replace('role="alert"', 'role="alert" hidden')
		.replace('autocomplete="current-password"', 'autocomplete="off" value="demo"')
		.replace('<label', '<p>Local demo · <b>root</b> / <b>demo</b></p><label');
	const frame = header.slice(header.indexOf('<header>'), header.indexOf('<main'))
		.replaceAll("{{ _('Log out') }}", 'Log out').replaceAll('{{ host }}', 'Archer-C6').replace('{{ title }}', 'Dashboard')
		.replace(/{{ wan[^}]*model.*?}}/, 'TP-Link Archer C6 v2')
		.replace(/{{ wan[^}]*bad.*?}}/, 'good').replace(/{{.*?}}/g, '#')
		.replace('href="/"', 'href="#admin/home"')
		.replace('id="status" href="#"', 'id="status" href="#admin/status/overview"')
		.replace('id="logout" href="#"', 'id="logout" href="#login"');
	return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
	<title>DeadSec • LuCI preview</title><meta name="color-scheme" content="dark">
	<style>${asset('deadsec/style.css')}
	::view-transition {pointer-events:none}
	.sim {display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:10px;background:var(--tint);font:13px var(--mono)}
	.sim b {margin-right:auto}
	.sim button:hover {background:var(--blue);color:white}
	body.blank > :not(#login),body:not(.blank) > #login {display:none!important}

	#login {text-align:left}
	#login p {font:13px var(--mono);margin-bottom:16px}
	#login p b {color:var(--good)}
	#login [hidden] {display:none}
	#login button {display:flex;gap:8px;align-items:center;justify-content:center}
	#login button:hover i {animation: none}
	#maincontent h2 {display:flex;align-items:center;gap:10px}
	#maincontent h2 i {width:23px;height:23px;color:var(--good)}
	#maincontent #home h2 {display:block}
	#maincontent .cbi-section {overflow-wrap:anywhere}
	#maincontent :focus:not(:focus-visible) {outline:none}
	dialog::backdrop {background:#000b}
	[role=status]:not(:empty) {background:var(--bar);color:var(--on-bar);padding:10px 14px;margin-bottom:12px;font:700 13px var(--mono)}
	@media(prefers-reduced-motion:no-preference) {
		#maincontent > .cbi-section, #maincontent > form, #maincontent > h2 {animation:decode .24s steps(6)}
		#login button:hover i {animation:boot-icon .4s steps(6)}
	}
	</style>
	<script>${header.split('<script>')[1].split('</script>')[0]}</script>
	<body class="blank"><main${login}</main>${frame}<main id="maincontent"><div id="tabmenu"></div></main>
	<footer><span>OpenWrt 25.12.7</span><span>LuCI // Simulated data</span></footer>
	<script>(${preview})();</script>`
		.replace('/* dashboard */', () => home + '\n' + asset('deadsec/menu.js'));
}

function preview() {
	const E = (tag,attrs={},children=[]) => {
		const el = document.createElement(tag);
		for (const [k,v] of Object.entries(attrs))
			if(typeof v === 'function') el.addEventListener(k,v);
			else if(k==='href' && String(v).startsWith('//192.0.2.2/'))
				el.setAttribute(k,'#admin/network/peer'+(v.includes('/admin/')?'/'+v.split('/admin/')[1]:''));
			else el.setAttribute(k,v);
		el.append(...children);
		return el;
	};
	const _ = s => s, rpc = {declare:()=>null};
	String.prototype.format = function(...args) {
		return this.replace(/%(?:\.\d)?[%dstm]/g,k=>{
			if(k==='%%') return '%';
			const v=args.shift();
			if(k==='%t') return '3d 04h 12m';
			if(k.endsWith('m')) return v>=1e6 ? (v/1e6).toFixed(+k[2])+' M' : (v/1e3).toFixed(+k[2])+' k';
			return v;
		});
	};
	const entry=(name,title,children={})=>({name,title,children});
	const group=(name,title,items)=>entry(name,title,Object.fromEntries(Object.entries(items).map(([k,v])=>[k,entry(k,v)])));
	const tree=entry('', '', {admin:entry('admin','',{
		home:entry('home','Dashboard'),
		status:group('status','Status',{overview:'Overview',routes:'Routes',logs:'System log',processes:'Processes',realtime:'Realtime graphs'}),
		system:group('system','System',{system:'System',admin:'Administration',startup:'Startup',flash:'Backup and update',reboot:'Reboot'}),
		network:group('network','Network',{network:'Interfaces',wifi:'Wi-Fi password',wireless:'Wireless',dhcp:'DHCP and DNS',usteer:'Wi-Fi roaming',firewall:'Firewall',diagnostics:'Diagnostics',peer:'Lobby AP'})
	})});
	const L={url:(...parts)=>'#'+parts.join('/'),resource:path=>'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>#/'+path,env:{dispatchpath:['admin','home']},
		require:async()=>({menu:{load:async()=>tree,getChildren:n=>Object.values(n.children)}})};
	/* dashboard */
	const remoteRadios=[36,6].map(channel=>({channel,enabled:true,ssid:'CityLink',key:'city-demo'}));
	const state={
		host:'Archer-C6', wan:true, lan:'192.168.0.1', dns:'Automatic', dhcp:true, start:100, limit:120,
		zone:'Asia/Kolkata', ntp:true, ssh:true, sshPort:22, firewall:true, forward:false, roaming:true,
		radios:[36,6].map(channel=>({channel,enabled:true,ssid:'CityLink',key:'city-demo',encryption:'WPA2-PSK',power:20})),
		services:{dnsmasq:true,dropbear:true,firewall:true,usteer:true},peer:true,peerName:'Lobby-AP'
	};

	const aps=state.radios.map((_,i)=>({isUp:()=>state.radios[i].enabled,isDisabled:()=>!state.radios[i].enabled,getIfname:()=>i,getActiveSSID:()=>state.radios[i].ssid,getChannel:()=>state.radios[i].channel,
		ubus:(a,b,k)=>k==='band'?i?'2g':'5g':k==='txpower'?state.radios[i].power:i?'HT20':'VHT80'}));
	const list=['Studio-PC','Pixel 9','ThinkPad','Kitchen speaker','Living room TV','Tablet','Laptop'].map((name,i)=>({
		name,mac:'demo-'+i,ip:'192.0.2.'+(10+i),signal:-39-i*5,ifname:Math.floor(i/3),router:i===6?'Lobby-AP':'Archer-C6',band:i<3||i===6?'5 GHz':'2.4 GHz',remote:i===6?'192.0.2.2':null
	}));
	const layout=['lan','lan','lan','lan','wan'].map((role,num)=>({role,num}));
	const ports=layout.map(({num})=>({link:num%2===0,speed:1000,port:num}));
	slow={wan:{isUp:()=>state.wan,getErrors:()=>['Enable the WAN interface to reconnect.'],getUptime:()=>1,getIPAddr:()=>'192.0.2.1'},lan:{getGatewayAddr:()=>null,getIPAddr:()=>state.lan},
		aps,usteer:{list,routers:[{name:'Lobby-AP',ip:'192.0.2.2'}]},dhcp:{},b:{model:'TP-Link Archer C6 v2',hostname:'Archer-C6'},wired:'wan',layout:{switch:{switch0:{ports:layout}}},ports};
	const sample=()=>({rx:1e6*(12+Math.random()*36),tx:1e6*(2+Math.random()*7)});
	history=Array.from({length:KEEP},sample);
	now={cpu:18,i:{uptime:1,load:[12500],memory:{available:72e6,total:128e6},root:{avail:448,used:64,total:512}},speed:{wan:history.at(-1),0:sample(),1:sample()}};
	peers['192.0.2.2']={data:{name:'Lobby-AP',model:'Archer C20',uptime:1,memory:now.i.memory,used:14,load:8500,layout,ports,radios:[{freq:5180,devices:1},{freq:2437,devices:0}],speed:sample()}};
	const $=selector=>document.querySelector(selector);
	const main=$('#maincontent'), login=$('#login form');
	const section=(title,...content)=>E('section',{class:'cbi-section'},[E('h3',{},[title]),...content]);
	const button=(title,click,style='')=>E('button',{type:'button',class:'btn '+style,click},[title]);
	const link=(title,path)=>E('a',{href:'#admin/'+path,class:'btn'},[title]);
	const actions=(...items)=>E('div',{class:'cbi-page-actions'},items);
	const table=(labels,rows)=>E('div',{class:'table'},[
		E('div',{class:'tr table-titles'},labels.map(l=>E('div',{class:'th'},[l]))),
		...rows.map(row=>E('div',{class:'tr'},row.map((v,i)=>E('div',{class:'td','data-title':labels[i]},[v]))))
	]);
	const logs=['Boot complete','WAN address assigned','Lobby-AP joined','Radio channels set to 36 and 6'];
	const message=text=>{
		$('#notice').textContent=text;
		logs.push(text);
		scrollTo(0,0);
	};
	function modal(title,content,action,run) {
		const d=E('dialog',{class:'modal','aria-label':title},[E('h4',{},[title]),content,
			actions(button('Close',()=>d.close()),action?button(action,()=>{d.close();run()},'primary'):'')]);
		d.onclose=()=>d.remove();
		document.body.append(d);
		d.showModal();
	}
	function field(obj,key,title,options={}) {
		const value=obj[key], flag=typeof value==='boolean', number=typeof value==='number';
		const type=flag?'checkbox':number?'number':options.type||'text';
		const input=Array.isArray(options)
			? E('select',{},options.map(v=>E('option',{value:v},[v])))
			: E('input',{type,...(flag?{}:{required:'',autocomplete:'off'}),...options});
		input.id='setting-'+(++field.index);
		input.name=input.id;
		if(flag) input.checked=input.defaultChecked=value;
		else if(input.options) for(const op of input.options) op.defaultSelected=op.value===String(value);
		else input.value=input.defaultValue=value;
		input.commit=()=>{obj[key]=flag?input.checked:number?Number(input.value):input.value};
		const reveal=type==='password'?button('Show',ev=>{
			input.type=input.type==='text'?'password':'text';
			ev.target.textContent=input.type==='text'?'Show':'Hide';
		}):'';
		return E('div',{class:'cbi-value'},[E('label',{for:input.id,class:'cbi-value-title'},[title]),
			E('div',{class:'cbi-value-field'},[input,reveal])]);
	}
	field.index=0;
	function settings(...content) {
		const form=E('form',{autocomplete:'off'},[...content,actions(button('Reset',()=>showPage()),E('button',{class:'btn primary',type:'submit'},['Save & Apply']))]);
		form.onsubmit=e=>{
			e.preventDefault();
			for(const control of form.elements)control.commit?.();
			showPage();
			message('Changes applied to this demo session.');
		};
		return form;
	}
	const bandName=i=>i?'2.4 GHz':'5 GHz';
	const processes=['procd','netifd','rpcd','uhttpd','hostapd','dnsmasq','usteer'];
	const stopped=new Set();
	function peerPage(){
		const connection=settings(section('TP-Link Archer C20 v5',field(state,'peer','Simulate AP online'),field(state,'peerName','Hostname',{maxlength:32})));
		if(!state.peer)return [connection,section('Offline',lastSeen(peerIP))];
		const tabs={'':'Overview','network/wifi':'Wi-Fi',home:'Traffic and ports','status/processes':'Processor','status/overview':'Memory'};
		const key=location.hash.split('/').slice(3).join('/');
		const nav=E('ul',{class:'tabs'},Object.entries(tabs).map(([path,title])=>
			E('li',{class:key===path?'active':''},[E('a',{href:'#admin/network/peer'+(path?'/'+path:'')},[title])])));
		if(key==='network/wifi') return [nav,settings(...remoteRadios.map((r,i)=>section(bandName(i),
			field(r,'enabled','On'),field(r,'ssid','Name',{maxlength:32}),field(r,'key','Demo password',{type:'password',minlength:8,maxlength:63}))))];
		if(key==='home')return [nav,E('div',{id:'home'},[section('Wi-Fi traffic',facts([['Download',rate(peers[peerIP].data.speed?.tx)],['Upload',rate(peers[peerIP].data.speed?.rx)]])),portBoxes(portList(layout,bandPeer.ports))])];
		if(key==='status/processes')return [nav,section('CPU usage',table(['Process','CPU'],[['hostapd','7%'],['usteer','4%'],['Other','3%']]))];
		if(key==='status/overview')return [nav,section('Memory',table(['Free','Used','Total'],[['32 MB','32 MB','64 MB']]))];
		const tileGroup=peer(slow.usteer.routers[0]);
		tileGroup.querySelector('h3 a')?.remove();
		const clients=slow.usteer.list.filter(d=>d.remote);
		return [nav,connection,E('div',{id:'home'},[tileGroup]),section('Remote devices',...clients.map(device),clients.length?'':'No clients connected')];
	}
	const stationTable=()=>table(['Device','Router','Band','Signal'],slow.usteer.list.map(d=>[d.name,d.router,d.band,d.signal+' dBm']));
	const pages={
		overview:()=>[section('System',table(['Property','Value'],[
			['Hostname',state.host],['Model',slow.b.model],['Firmware','OpenWrt 25.12.7'],['Uptime','3d 04h 12m'],['Free memory','72 MB / 128 MB'],['Writable space','448 KiB']
		])),section('Wi-Fi devices on all routers',stationTable()),portBoxes(portList(layout,ports))],
		routes:()=>[section('Active IPv4 routes',table(['Network','Target','Gateway','Metric'],[
			...(state.wan?[['wan','0.0.0.0/0','192.0.2.254',10]]:[]),['lan',state.lan+'/24','On-link',0]
		]))],
		logs:()=>{
			const output=E('pre',{id:'syslog'}), filter=E('input',{type:'search',placeholder:'Filter events','aria-label':'Filter events'});
			filter.oninput=()=>output.textContent=logs.filter(l=>l.toLowerCase().includes(filter.value.toLowerCase())).join('\n')||'No matching events';
			filter.oninput();
			return [section('System events',filter,output,button('Clear demo log',()=>{logs.length=0;filter.oninput()}))];
		},
		processes:()=>[section('Running processes',table(['PID','Process','CPU','State','Action'],processes.map((p,i)=>[
			100+i,p,stopped.has(p)?'0%':(now.cpu/(i+2)).toFixed(1)+'%',stopped.has(p)?'Paused':'Running',
			button(stopped.has(p)?'Resume':'Pause',()=>{if(stopped.has(p))stopped.delete(p);else stopped.add(p);showPage()})
		])))],
		realtime:()=>[E('div',{id:'home'},[draw().querySelector('.live')])],
		system:()=>[settings(section('General settings',field(state,'host','Hostname',{maxlength:32,pattern:'[a-zA-Z0-9\\-]+'}),
			field(state,'zone','Timezone',['Asia/Kolkata','UTC','Europe/London','America/Los_Angeles']),field(state,'ntp','Enable NTP')))],
		admin:()=>[settings(section('SSH access',field(state,'ssh','Enable SSH'),field(state,'sshPort','Port',{min:1,max:65535})))],
		startup:()=>[settings(section('Start on boot',...Object.keys(state.services).map(name=>field(state.services,name,name))))],
		flash:()=>[section('Configuration backup',E('p',{},['Export the simulated configuration. Passwords are excluded.']),
			button('Download backup',()=>{
				const file=JSON.stringify(state,(k,v)=>k==='key'?undefined:v,2);
				E('a',{download:'deadsec-demo.json',href:'data:application/json,'+encodeURIComponent(file)}).click();
			},'primary')),section('Firmware',E('p',{},['OpenWrt 25.12.7 · TP-Link Archer C6 v2']),
			button('Simulate update',()=>modal('Firmware update','Preview the reboot sequence. No firmware is written.','Continue',reboot)))],
		reboot:()=>[section('Restart '+state.host,button('Reboot',()=>modal('Reboot router','Restart this demonstration and return to login?','Reboot',reboot),'danger'))],
		network:()=>[settings(section('WAN · PPPoE',field(state,'wan','Enable interface'),link('Diagnostics','network/diagnostics')),
			section('LAN · Static address',field(state,'lan','IPv4 address',{pattern:'(?:(?:25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])'}),link('DHCP and DNS','network/dhcp')))],
		wifi:()=>[settings(E('p',{},['Use demo values only. Match the name and password on both routers for roaming.']),
			...state.radios.map((r,i)=>section(bandName(i),field(r,'enabled','On'),field(r,'ssid','Name',{maxlength:32}),
				field(r,'key','Password',{type:'password',minlength:8,maxlength:63}),E('small',{},['8–63 characters']))),
			link('All Wi-Fi settings','network/wireless'))],
		wireless:()=>[settings(...state.radios.map((r,i)=>section(r.ssid+' · '+bandName(i),
			field(r,'enabled','On'),field(r,'channel','Channel',i?[1,6,11]:[36,40,44,48]),
			field(r,'power','Transmit power (dBm)',{min:1,max:20}),field(r,'encryption','Encryption',['WPA2-PSK','WPA2/WPA3','WPA3-SAE'])
		)),link('Wi-Fi password','network/wifi'))],
		dhcp:()=>[settings(section('DHCP server',field(state,'dhcp','Enabled'),field(state,'start','Start',{min:1,max:254}),field(state,'limit','Limit',{min:1,max:254}),
			field(state,'dns','DNS forwarding'))),section('Active leases',table(['Host','IPv4 address'],slow.usteer.list.map(d=>[d.name,d.ip])))],
		usteer:()=>[settings(section('Client steering',field(state,'roaming','Enable roaming'),link('Lobby AP','network/peer'))),controls(),roamingHistory(),section('Associated devices',stationTable())],
		peer:peerPage,
		firewall:()=>[settings(section('General settings',field(state,'firewall','Enable SYN flood protection'),field(state,'forward','Allow forwarding between zones')))],
		diagnostics:()=>{
			const target=E('input',{value:'openwrt.org','aria-label':'Host'}),result=E('pre',{'aria-live':'polite'},['Ready']);
			const run=cmd=>{
				result.textContent='Simulating '+cmd+'…';
				setTimeout(()=>result.textContent=!state.wan?'Network unreachable':target.value+'\n'+({
					Ping:'3 transmitted, 3 received · 0% loss · 14 ms',
					Traceroute:'1  '+state.lan+'   1 ms\n2  192.0.2.254   8 ms\n3  203.0.113.4   14 ms',
					Lookup:'Address 203.0.113.4'
				})[cmd],600);
			};
			return [section('Simulated network tests',target,actions(...['Ping','Traceroute','Lookup'].map(cmd=>button(cmd,()=>run(cmd)))),result)];
		}
	};
	let loggedIn=false, page='';
	const peerIP='192.0.2.2', bandPeer=peers[peerIP].data;
	delete peers[peerIP];
	let pollNumber=0;
	function samplePeer(){
		if(!state.peer)return unavailable(peerIP);
		// Feed the same validator and counter calculations as LuCI.
		const seconds=performance.now()/1000+500;
		const data=structuredClone(bandPeer);
		data.uptime=Math.floor(seconds);
		data.cpu=[Math.floor(seconds*14),0,0,Math.floor(seconds*86),0];
		data.radios.forEach(r=>{
			r.id='radio-'+r.freq;
			r.tx=Math.round(seconds*1600000);
			r.rx=Math.round(seconds*240000);
		});
		if(!peers[peerIP]?.data || Date.now()-peers[peerIP].seen>=1000)acceptPeer(peerIP,data);
		else Object.assign(peers[peerIP].data,{name:data.name,radios:data.radios});
	}
	function controls(){
		const moving=list[1], next=moving.remote?state.host:state.peerName;
		const control=(id,text,available=true)=>E('button',{type:'button',class:'btn','data-sim':id,...(available?{}:{disabled:''})},[text]);
		return E('div',{class:'sim'},[
			E('b',{},['Demo controls']),
			control('move','Move Pixel 9 to '+next,state.peer&&state.roaming&&remoteRadios[0].enabled&&state.radios[0].enabled),
			control('band','Switch tablet band',state.radios.every(r=>r.enabled)),
			control('link',state.peer?'Disconnect AP':'Reconnect AP')
		]);
	}
	function demoHome(){
		const panel=draw();
		(panel.querySelector('.peer')||panel.querySelector('.roams')).before(controls());
		return panel;
	}
	main.addEventListener('click',e=>{
		const action=e.target.dataset.sim;
		if(!action)return;
		observe(slow.usteer,state.host);
		if(action==='move')list[1].remote=list[1].remote?null:peerIP;
		if(action==='band'){
			list[5].ifname=1-list[5].ifname;
			list[5].band=bandName(list[5].ifname);
		}
		if(action==='link')state.peer=!state.peer;
		const offset=e.target.getBoundingClientRect().top;
		if(page==='home'){
			refreshData();
			updatePanel();
		}else showPage();
		const focus=main.querySelector('[data-sim="'+action+'"]');
		focus.focus({preventScroll:true});
		scrollBy(0,focus.getBoundingClientRect().top-offset);
	});
	const groups=tree.children.admin.children;
	// The rail hides text labels but still needs names for keyboard and screen reader navigation.
	addEventListener('load',()=>{
		for(const item of document.querySelectorAll('#sidebar > ul > li > :is(a,button)'))
			item.setAttribute('aria-label',item.textContent);
	});
	$('#status').title='Overview';
	const icons={overview:'home',routes:'route',logs:'page',processes:'cpu',realtime:'traffic',system:'cpu',admin:'key',startup:'clock',flash:'save',reboot:'restart',network:'port',wifi:'wifi',wireless:'wifi',dhcp:'devices',usteer:'signal',firewall:'shield',diagnostics:'globe',peer:'router'};
	function refreshData(){
		slow.b.hostname=state.host;
		$('.brand span').textContent=$('#status b').textContent=$('#login h1').textContent=state.host;
		$('#status b').className=state.wan?'good':'bad';
		$('#status span').textContent=state.wan?slow.b.model:'Internet down';
		slow.usteer.routers[0].name=bandPeer.name=state.peerName;
		
		slow.usteer.list=list.filter(d=>d.remote?state.peer&&remoteRadios[0].enabled:state.radios[d.ifname].enabled)
			.map(d=>({...d,router:d.remote?state.peerName:state.host,ssid:d.remote?remoteRadios[0].ssid:state.radios[d.ifname].ssid}));
		bandPeer.memory={available:32e6,total:64e6};
		bandPeer.ports=ports.map((p,i)=>({...p,speed:100,link:i===0}));
		bandPeer.radios=remoteRadios.flatMap((r,i)=>r.enabled?[{freq:i?2437:5180,devices:i?0:slow.usteer.list.filter(d=>d.remote).length}]:[]);
		observe(slow.usteer,state.host);
		samplePeer();
		ports.at(-1).link=state.wan;
		if(!state.wan)now.speed.wan={rx:0,tx:0};
	}
	function showPage(){
		refreshData();
		const parts=location.hash.slice(1).split('/');
		const group=groups[parts[1]], sub=group?.children[parts[2]];
		page=sub?.name||'home';
		const title=sub?.title||'Dashboard';
		document.documentElement.dataset.accent=page==='peer'?'green':'blue';
		document.title=title+' | DeadSec demo';
		$('#crumbs').replaceChildren(...(sub?[group.title,title]:[title]).map(t=>E('span',{},[t])));
		for(const a of document.querySelectorAll('#sidebar a')){
			const active=a.hash===(sub?'#'+parts.slice(0,3).join('/'):'#admin/home');
			a.classList.toggle('active',active);
			if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
		}
		for(const li of document.querySelectorAll('#sidebar > ul > li:has(button)')){
			const current=!!li.querySelector('.active');
			li.classList.toggle('current',current);
			li.classList.toggle('open',current);
			li.firstElementChild.setAttribute('aria-expanded',current&&document.documentElement.dataset.nav==='wide');
		}
		main.replaceChildren(E('div',{role:'status',id:'notice'}));
		if(page==='home') main.append(demoHome());
		else main.append(E('h2',{},[icon(icons[page]),title]),...pages[page]());
	}
	function route(){
		$('#find[open]')?.close();
		document.querySelectorAll(':popover-open').forEach(p=>p.hidePopover());
		if(location.hash==='#login') loggedIn=false;
		const update=()=>{
			document.body.classList.toggle('blank',!loggedIn);
			if(loggedIn){
				showPage();
				main.tabIndex=-1;
				main.focus({preventScroll:true});
			}else{
				page='';
				document.title='Log in | DeadSec demo';
				main.replaceChildren();
				login.reset();
				login.querySelector('[role=alert]').hidden=true;
				$('#luci_password').focus();
			}
			scrollTo(0,0);
		};
		if(document.documentElement.hasAttribute('data-still')||matchMedia('(prefers-reduced-motion: reduce)').matches)update();
		else document.startViewTransition(update);
	}
	function reboot(){
		main.replaceChildren(section('Rebooting…',E('p',{class:'spinning'},['Restarting the demo'])));
		page='';
		setTimeout(()=>location.hash='login',1100);
	}
	login.querySelector('button').prepend(icon('key'));
	login.onsubmit=e=>{
		e.preventDefault();
		loggedIn=$('#luci_username').value==='root'&&$('#luci_password').value==='demo';
		login.querySelector('[role=alert]').hidden=loggedIn;
		if(loggedIn){
			if(location.hash==='#admin/home')route();else location.hash='admin/home';
		}
	};
	document.addEventListener('keydown',ev=>{
		if(!loggedIn&&(ev.key==='/'||ev.key==='k'))ev.stopImmediatePropagation();
	},true);
	document.addEventListener('click',ev=>{
		const a=ev.target.closest('a');
		if(!a||!a.hash.startsWith('#admin/'))return;
		$('#find[open]')?.close();
		if(a.hash===location.hash){ev.preventDefault();route()}
	});
	addEventListener('hashchange',route);
	setInterval(()=>{
		if(document.hidden||!['home','realtime'].includes(page))return;
		now.cpu=Math.round(10+Math.random()*20);
		history.shift();
		history.push(now.speed.wan=state.wan?sample():{rx:0,tx:0});
		if(++pollNumber%3===0)samplePeer();
		if(pollNumber%10===0)observe(slow.usteer,state.host);
		updatePanel();
	},3000);
	function updatePanel(){
		const panel=$('#home'),next=demoHome();
		if(page==='realtime'){sync(panel.firstChild,next.querySelector('.live'));return}
		const expanded=new Set([...panel.querySelectorAll('details[open]')].map(d=>d.dataset.mac));
		next.querySelectorAll('details').forEach(d=>d.open=expanded.has(d.dataset.mac));
		sync(panel,next);
	}
}
mkdirSync('out',{recursive:true});
writeFileSync('out/preview.html',render());
console.log('Preview at http://127.0.0.1:8175');
createServer((req,res)=>{
	res.setHeader('Content-Type','text/html; charset=utf-8');
	res.end(render());
}).listen(8175,'127.0.0.1');
