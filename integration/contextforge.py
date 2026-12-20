"""Disposable loopback-only ContextForge smoke test. Run from the repository root."""
import json, os, secrets, socket, subprocess, sys, tempfile, time
from contextlib import ExitStack
import httpx

def stop(proc):
    proc.terminate()
    try:
        proc.wait(timeout=8)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()

def check(condition, message):
    if not condition:
        raise RuntimeError(message)

with ExitStack() as stack:
    directory = stack.enter_context(tempfile.TemporaryDirectory())
    key = secrets.token_hex(32)
    node = subprocess.Popen(['node', 'examples/contextforge.ts'], stdout=subprocess.PIPE,
                            text=True, env=dict(os.environ, ANF_GATEWAY_TOKEN=key))
    stack.callback(stop, node)
    url = node.stdout.readline().strip()
    check(url.startswith('http://127.0.0.1:'), 'Unexpected upstream')
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        port = s.getsockname()[1]
    env = dict(DEFAULT_USER_PASSWORD=secrets.token_hex(32)+'Ab1!',BASIC_AUTH_PASSWORD=secrets.token_hex(32)+'Ab1!',PATH=os.environ['PATH'], HOME=directory, JWT_SECRET_KEY=secrets.token_hex(32),
               AUTH_ENCRYPTION_SECRET=secrets.token_hex(32), SSRF_ALLOW_LOCALHOST='true',
               SSRF_ALLOW_PRIVATE_NETWORKS='false', PLATFORM_ADMIN_PASSWORD=secrets.token_urlsafe(32)+'Aa1!',
               PLATFORM_ADMIN_EMAIL='admin@example.com', DATABASE_URL='sqlite:///./test.db')
    log = stack.enter_context(tempfile.TemporaryFile(mode='w+'))
    gateway = subprocess.Popen([sys.executable,'-m','uvicorn','mcpgateway.main:app','--host',
                                '127.0.0.1','--port',str(port)],cwd=directory,env=env,stdout=log,stderr=log)
    stack.callback(stop, gateway)
    jwt = subprocess.check_output([sys.executable,'-m','mcpgateway.utils.create_jwt_token',
                                   '-u',env['PLATFORM_ADMIN_EMAIL'],'--admin','-e','5'],
                                  cwd=directory,env=env,stderr=log,text=True).strip().splitlines()[-1]
    client = stack.enter_context(httpx.Client(base_url=f'http://127.0.0.1:{port}',trust_env=False,
                                  timeout=25,follow_redirects=True,headers={'Authorization':'Bearer '+jwt}))
    for _ in range(240):
        check(gateway.poll() is None, 'Gateway quit early')
        try:
            if client.get('/health').is_success:
                break
        except httpx.ConnectError:
            pass
        time.sleep(.25)
    else:
        raise RuntimeError('Gateway startup timed out')
    print('ContextForge ready',flush=True)
    reg = client.post('/gateways',json=dict(name='anf',url=url,transport='STREAMABLEHTTP',
                      authType='bearer',authToken=key))
    reg.raise_for_status()
    tools = client.get('/tools').raise_for_status().json()
    names = [tool['name'] for tool in tools]
    print('Discovered', names)
    check(len(names)==1 and 'listslots' in names[0].lower().replace('-','').replace('_',''), 'Unexpected tools')
    def call(name, date):
        return client.post('/rpc',json=dict(jsonrpc='2.0',id=1,method='tools/call',
                           params=dict(name=name,arguments=dict(input=dict(date=date))))).raise_for_status().json()
    data = call(names[0], '2026-12-18')
    def outcome(reply):
        return json.loads(reply['result']['content'][0]['text'])
    check(outcome(data)=={'ok':True,'result':{'slots':['t1-slot-1']}},'Wrong slot')
    bad = call(names[0], 'bad')
    check(bad['result']['isError'] and outcome(bad).get('error')=='invalid_input','Bad date accepted')
    print('PASS slot lookup and invalid date rejection')
    write = client.post('/rpc',json=dict(jsonrpc='2.0',id=2,method='tools/call',
                         params=dict(name='anf-booking-reserveslot',arguments=dict(
                             input=dict(slotId='t1-slot-1'),idempotencyKey='try-write'))))
    error = write.raise_for_status().json()['error']
    check(error['code']==-32601 and 'Tool not found' in error['message'], 'Unexpected write result')
    print('PASS unadvertised reserve tool unavailable (-32601)')
