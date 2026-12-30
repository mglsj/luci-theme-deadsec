"""Fills the demo system with made-up data. Run by demo.sh: data.py ROOT PORT [OPTION...]"""
import json, os, re, sys

OPTIONS = {'c6', 'c20', 'down', 'cable', 'offline'}
check = sys.argv[1] == '--check'
options = set(sys.argv[2 if check else 3:])
if options - OPTIONS or {'c6', 'c20'} <= options or ('c20' in options and options & {'down', 'cable'}):
    sys.exit('Usage: bash demo/demo.sh [c6|c20] [down] [cable] [offline]. "down" and "cable" are for the c6.')
if check:
    sys.exit()

ROOT, PORT = sys.argv[1:3]
AP = 'c20' in options
HERE, OTHER = ('192.168.0.2', '192.168.0.1') if AP else ('192.168.0.1', '192.168.0.2')
C6 = {'name': 'C6-Router', 'model': 'TP-Link Archer C6 v2 (EU/RU/JP)', 'board': 'tplink,archer-c6-v2', 'memory': 122e6}
C20 = {'name': 'Lobby-AP', 'model': 'TP-Link Archer C20 v5', 'board': 'tplink,archer-c20-v5', 'memory': 58e6}
ME, PEER = (C20, C6) if AP else (C6, C20)
mac = lambda i: '02:00:00:00:00:%02X' % i


def write(path, text, mode=0o644):
    path = ROOT + path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='\n') as f:
        f.write(text)
    os.chmod(path, mode)


def service(name, methods):
    """A service on the router's message bus that always gives the same answers: {method: (arguments, answer)}"""
    write(f'/mock/{name}.methods', json.dumps({m: a for m, (a, _) in methods.items()}))
    for method, (_, answer) in methods.items():
        write(f'/mock/{name}.{method}', json.dumps(answer))
    write(f'/usr/libexec/rpcd/{name}', f'#!/bin/sh\ncase "$1" in\nlist) cat /mock/{name}.methods ;;\ncall) cat "/mock/{name}.$2" ;;\nesac\n', 0o755)


# The router itself
total = int(ME['memory'])
service('system', {
    'board': ({}, {'kernel': '6.12.122', 'hostname': ME['name'], 'system': 'Demo', 'model': ME['model'], 'board_name': ME['board'], 'rootfs_type': 'squashfs',
        'release': {'distribution': 'OpenWrt', 'version': 'demo', 'revision': 'demo', 'target': 'demo', 'description': 'OpenWrt demo'}}),
    'info': ({}, {'localtime': 1798000000, 'uptime': 275400, 'load': [8500, 6200, 5100],
        'memory': {'total': total, 'free': total // 4, 'shared': 300000, 'buffered': 3500000, 'available': total * 2 // 5, 'cached': total // 6},
        'root': {'total': 384, 'free': 190, 'used': 194, 'avail': 190}, 'tmp': {'total': 60000, 'free': 58800, 'used': 1200, 'avail': 58800}, 'swap': {'total': 0, 'free': 0}})})


# Connections
def interface(name, l3, proto, address, mask, **more):
    return {'interface': name, 'up': True, 'pending': False, 'available': True, 'autostart': True, 'dynamic': False, 'uptime': 275300, 'l3_device': l3, 'device': l3,
        'proto': proto, 'metric': 0, 'dns_metric': 0, 'ipv4-address': [{'address': address, 'mask': mask}], 'ipv6-address': [], 'ipv6-prefix': [], 'ipv6-prefix-assignment': [],
        'route': [], 'dns-server': [], 'dns-search': [], 'neighbors': [], 'inactive': {}, 'data': {}, **more}


default_route = lambda via: [{'target': '0.0.0.0', 'mask': 0, 'nexthop': via, 'source': '0.0.0.0/0'}]
lan = interface('lan', 'br-lan', 'static', HERE, 24, route=default_route(OTHER) if AP else [])
wan = interface('wan', 'pppoe-wan', 'pppoe', '100.64.20.7', 32, route=default_route('100.64.16.1'), **{'device': 'eth0.2', 'dns-server': ['100.64.16.2']})
if 'down' in options:
    wan.update({'up': False, 'route': [], 'dns-server': [], 'ipv4-address': [], 'errors': [{'subsystem': 'pppoe', 'code': 'AUTH_FAILED'}]})
    del wan['uptime'], wan['l3_device']
service('network.interface', {'dump': ({}, {'interface': [lan] if AP else [lan, wan]})})
if not AP:
    service('network.interface.wan', {'status': ({}, wan)})
service('network', {'get_proto_handlers': ({}, {'static': {}, 'dhcp': {}, 'pppoe': {}, 'none': {}})})

# Traffic that goes up and down, from the clock
write('/usr/libexec/rpcd/network.device', '''#!/bin/sh
case "$1" in
list) echo '{"status":{"name":"x"}}' ;;
call)
	read i; s=$(($(date +%s) % 100000)); w=$((s % 40)); [ $w -gt 20 ] && w=$((40 - w))
	case "$i" in
	*pppoe*|*eth0*) rx=$((s * 1500000 + w * w * 30000)); tx=$((s * 90000 + w * 9000)) ;;
	*phy0*) tx=$((s * 1200000 + w * 20000)); rx=$((s * 70000)) ;;
	*) tx=$((s * 150000)); rx=$((s * 20000)) ;;
	esac
	echo "{\\"statistics\\":{\\"rx_bytes\\":$rx,\\"tx_bytes\\":$tx}}" ;;
esac
''', 0o755)


# Devices, Wi-Fi and network ports
def device(name, kind='ethernet', **more):
    return {'name': name, 'type': 1, 'devtype': kind, 'mac': mac(80), 'mtu': 1500, 'qlen': 1000, 'up': True,
        'flags': {'up': True, 'broadcast': True, 'multicast': True, 'loopback': False, 'pointtopoint': False}, 'ipaddrs': [], 'ip6addrs': [],
        'stats': {'rx_bytes': 91234567890, 'tx_bytes': 8123456789, 'rx_packets': 9, 'tx_packets': 8},
        'link': {'carrier': True, 'speed': 1000, 'duplex': 'full'}, 'wireless': kind == 'wlan', **more}


def radio(i, channel, frequency, modes, width):
    info = {'ssid': 'HomeWiFi', 'bssid': mac(70 + i), 'country': 'IN', 'mode': 'Master', 'channel': channel, 'frequency': frequency, 'frequency_offset': 0, 'txpower': 20,
        'txpower_offset': 0, 'quality': 55, 'quality_max': 70, 'noise': -95, 'signal': -58, 'bitrate': 400000,
        'encryption': {'enabled': True, 'wpa': [2], 'authentication': ['psk'], 'ciphers': ['ccmp']}, 'htmodes': ['HT20', 'VHT80'], 'hwmodes': ['ac', 'n'],
        'hwmodes_text': modes, 'hwmode': modes, 'htmode': width, 'hardware': {'id': [0, 0, 0, 0], 'name': 'Demo radio'}, 'phy': f'phy{i}'}
    return {'up': True, 'pending': False, 'autostart': True, 'disabled': False, 'retry_setup_failed': False,
        'config': {'band': '5g' if frequency > 4000 else '2g', 'channel': str(channel), 'htmode': width},
        'interfaces': [{'section': f'default_radio{i}', 'ifname': f'phy{i}-ap0', 'config': {'mode': 'ap', 'ssid': 'HomeWiFi', 'network': ['lan']}, 'vlans': [], 'stations': [], 'iwinfo': info}],
        'iwinfo': {k: v for k, v in info.items() if k not in ('ssid', 'bssid', 'mode')}}


names = ['Pixel-8', 'ThinkPad', 'LivingRoom-TV', 'Kitchen-speaker', 'iPad', 'Doorbell-camera-front']
hints = {mac(i + 1): {'ipaddrs': [f'192.168.0.{110 + i}'], 'ip6addrs': [], 'name': n} for i, n in enumerate(names)}
hints[mac(90)] = {'ipaddrs': [OTHER], 'ip6addrs': [], 'name': PEER['name']}
leases = [{'expires': 30000 + i * 700, 'hostname': n, 'macaddr': mac(i + 1), 'ipaddr': f'192.168.0.{110 + i}', 'duid': None} for i, n in enumerate(names)]
if 'cable' in options:
    leases.append({'expires': 3000, 'hostname': 'desktop-pc', 'macaddr': mac(0x77), 'ipaddr': '192.168.0.150'})
if AP:
    # An access point gives out no addresses, so it doesn't know every name
    leases = []
    for i in (1, 2):
        del hints[mac(i)]['name']

devices = {n: device(n) for n in ['eth0', 'eth0.1', 'eth0.2']}
devices['br-lan'] = device('br-lan', 'bridge', bridge=True, ports=['eth0.1', 'phy0-ap0', 'phy1-ap0'], id='x', stp=False)
devices.update({n: device(n, 'wlan') for n in ['phy0-ap0', 'phy1-ap0']})
if not AP:
    devices['pppoe-wan'] = device('pppoe-wan', 'ppp')

# The real routers' switch layouts: number, role, and place in its row where the board file has one
layout = [(1, 'lan'), (2, 'lan'), (3, 'lan'), (4, 'lan'), (0, 'wan')] if AP else [(2, 'lan', 1), (3, 'lan', 2), (4, 'lan', 3), (5, 'lan', 4), (1, 'wan')]
ports = [dict(zip(('num', 'role', 'index'), p)) for p in layout] + [{'num': 6 if AP else 0, 'device': 'eth0'}]
board = {'model': {'id': ME['board'], 'name': ME['model']}, 'switch': {'switch0': {'enable': True, 'reset': True, 'ports': ports, 'roles': []}},
    'network': {'lan': {'device': 'eth0.1'}, 'wan': {'device': 'eth0.2'}}}
write('/etc/board.json', json.dumps(board))
speeds = {0: 100, 1: 100, 6: 1000} if AP else {0: 1000, 1: 1000, 2: 1000, 4: 100, 6: 1000}
# The C6's switch starts with a list of the devices behind each port, which LuCI takes for ports
seen = '' if AP else 'Global attributes:\n\tarl_table: address resolution table\n' + ''.join(f'Port {n}: MAC {mac(i).lower()}\n' for i, n in enumerate((0, 0, 1, 2, 2, 4)))
write('/mock/swconfig', seen + ''.join(f'Port {n}:\n\tpvid: 1\n\tlink: port:{n} ' + (f'link:up speed:{speeds[n]}baseT full-duplex auto\n' if n in speeds else 'link:down\n') for n in range(7)) + 'VLAN 1:\n\tvid: 1\n')
service('luci-rpc', {
    'getHostHints': ({}, hints), 'getNetworkDevices': ({}, devices),
    'getWirelessDevices': ({}, {'radio0': radio(0, 36, 5180, 'ac/n', 'VHT80'), 'radio1': radio(1, 1, 2412, 'b/g/n', 'HT20')}),
    'getBoardJSON': ({}, board), 'getDHCPLeases': ({'family': 0}, {'dhcp_leases': leases, 'dhcp6_leases': []}), 'getDUIDHints': ({}, {})})


def station(i, signal, rx, tx):
    side = {'mhz': 80, 'vht': True, 'mcs': 7, 'nss': 2, 'short_gi': True, 'bytes': 1, 'packets': 2}
    return {'mac': mac(i), 'signal': signal, 'signal_avg': signal, 'noise': -95, 'inactive': 20, 'connected_time': 4000, 'thr': 200000, 'authorized': True, 'authenticated': True,
        'rx': {**side, 'rate': rx, 'drop_misc': 0}, 'tx': {**side, 'rate': tx, 'failed': 0, 'retries': 1}}


service('iwinfo', {
    'assoclist': ({'device': 'x', 'mac': 'x'}, {'results': [station(1, -48, 866700, 780000), station(2, -61, 585000, 433300), station(4, -55, 65000, 72200)]}),
    'devices': ({}, {'devices': ['phy0-ap0', 'phy1-ap0']})})

# usteer: who is connected where, and who else hears them
here5, here2, there5, there2 = 'hostapd.phy0-ap0', 'hostapd.phy1-ap0', OTHER + '#hostapd.phy1-ap0', OTHER + '#hostapd.phy0-ap0'
node = lambda frequency, devices: {'bssid': mac(70), 'freq': frequency, 'n_assoc': devices, 'noise': -95, 'load': 12, 'max_assoc': 0, 'ssid': 'HomeWiFi', 'roam_events': {'source': 0, 'target': 0}, 'rrm_nr': []}
on = lambda signal: {'connected': True, 'signal': signal}
hears = lambda signal: {'connected': False, 'signal': signal}
service('usteer', {
    'get_clients': ({}, {mac(1).lower(): {here5: on(-48), there5: hears(-77)}, mac(2).lower(): {here5: on(-61), here2: hears(-55)}, mac(4).lower(): {here2: on(-55), there2: hears(-79)},
        mac(3).lower(): {there5: on(-52)}, mac(5).lower(): {there5: on(-66), here5: hears(-71)}, mac(6).lower(): {there2: on(-73)}}),
    'local_info': ({}, {here5: node(5180, 2), here2: node(2412, 1)}), 'remote_info': ({}, {there5: node(5745, 2), there2: node(2462, 1)}),
    'remote_hosts': ({}, {OTHER: {'id': 1}})})

# LuCI shows Wi-Fi and switch pages only when these exist
for tool in ('wifi', 'swconfig'):
    write(f'/sbin/{tool}', '#!/bin/sh\n', 0o755)
service('service', {'list': ({'name': 'x'}, {})})
service('network.rrdns', {'lookup': ({'addrs': [], 'timeout': 0, 'limit': 0}, {OTHER: PEER['name']})})
service('log', {'read': ({'lines': 1, 'stream': True, 'oneshot': True},
    {'log': [{'msg': f'usteer: station {mac(4).lower()} signal=-55', 'id': i, 'priority': 30, 'source': 1, 'time': 1797949000000 + i * 1000} for i in range(60)]})})

# Settings files, for the pages that edit them
write('/etc/config/network', f"""config interface 'loopback'
	option device 'lo'
	option proto 'static'
config globals 'globals'
config device
	option name 'br-lan'
	option type 'bridge'
	list ports 'eth0.1'
config interface 'lan'
	option device 'br-lan'
	option proto 'static'
	list ipaddr '{HERE}/24'
""" + ('' if AP else """config interface 'wan'
	option device 'eth0.2'
	option proto 'pppoe'
	option username 'demo'
"""))
write('/etc/config/system', f"""config system
	option hostname '{ME['name']}'
	option timezone 'UTC'
	option log_size '128'
config timeserver 'ntp'
	option enabled '1'
	list server '0.openwrt.pool.ntp.org'
""")
write('/etc/config/wireless', ''.join(f"""config wifi-device 'radio{i}'
	option type 'mac80211'
	option band '{band}'
	option channel '{channel}'
	option htmode '{width}'
config wifi-iface 'default_radio{i}'
	option device 'radio{i}'
	option network 'lan'
	option mode 'ap'
	option ssid 'HomeWiFi'
	option encryption 'psk2'
	option key 'not-a-real-key'
""" for i, band, channel, width in ((0, '5g', 36, 'VHT80'), (1, '2g', 1, 'HT20'))))

if AP:
    # The same accent as the real one
    with open(ROOT + '/etc/config/luci', 'a') as f:
        f.write("\nconfig theme 'deadsec'\n\toption accent 'green'\n")

# LuCI's own service, with two changes: port states come from a file, and one method that would wait for itself is off
path = '/usr/share/rpcd/ucode/luci'
code = open(ROOT + path).read()
for old, new in (('popen(`swconfig dev ${shellquote(request.args.switch)} show 2>/dev/null`)', "open('/mock/swconfig')"),
        ("const devs = ubus.call('network.device', 'status');", 'const devs = null;')):
    if code.count(old) != 1:
        sys.exit(f'LuCI changed; update demo/data.py: {old}')
    code = code.replace(old, new)
write(path, code)

# The other router is this demo again under its second local name, with the other router's name and numbers.
# LuCI groups requests per drawn frame, and a hidden browser pane draws none: use a timer instead.
cpu = 'await o(location.protocol+"//"+(location.hostname=="localhost"?"127.0.0.1":"localhost")+":%s/cgi-bin/deadsec",a)' % PORT
memory = {'total': PEER['memory'], 'free': PEER['memory'] * .28, 'available': PEER['memory'] * .36}
answer = 'throw new TypeError("offline demo")' if 'offline' in options else (
    'const r=await(%s).json();Object.assign(r,%s);r.ports.forEach(p=>p.link=p.port==1);return new Response(JSON.stringify(r))'
    % (cpu, json.dumps({'name': PEER['name'], 'model': PEER['model'], 'uptime': 93600, 'memory': memory})))
path = '/www/luci-static/resources/cbi.js'
write(path, open(ROOT + path).read() + '''
{const o=window.fetch;window.fetch=async(u,a)=>{if(!/^\\/\\/%s\\/cgi-bin\\/deadsec$/.test(u))return o(u,a);%s}}
window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),16);
''' % (re.escape(OTHER), answer))
