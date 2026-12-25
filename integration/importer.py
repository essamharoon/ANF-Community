"""Exercise the guided importer in Chromium with a disposable local console."""
import json
import secrets
import shutil
import subprocess
import tempfile
from playwright.sync_api import sync_playwright, expect

# The reader never sends requests to the example API.
fixture = """
import {consoleApp} from './console/server.mjs'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
const server=createServer()
server.listen(0,'127.0.0.1',()=>{
  const origin='http://localhost:'+server.address().port
  const instance=consoleApp({origin,dir:process.argv[1],owner:createHash('sha256').update(process.env.TEST_KEY).digest('hex'),
    aiTransport:async(url,opts)=>{
      if(opts.method==='GET'&&url==='http://127.0.0.1:11434/api/tags')return Response.json({models:[{name:'sample:7b'}]})
      if(opts.method==='GET'&&url==='https://api.openai.com/v1/models')return Response.json({data:[{id:'other'},{id:'gpt-6.2-sol'}]})
      throw Error('Unexpected AI request')
    },
    reader:async url=>{
      if(url.href==='https://catalog.example.org/categories?item=Blue+mug')return {category:{label:'Ceramics'},internal:'hidden'}
      if(url.href!=='https://catalog.example.org/items?q=blue')throw Error('Unexpected request')
      return {items:[{title:'Blue mug',internal:'hidden'}]}
    }})
  server.on('request',instance.app)
  console.log(origin)
})
"""
schema = {"type":"object","properties":{"items":{"type":"array","items":{
    "type":"object","properties":{"title":{"type":"string"}}}}}}
operation = {"summary":"Browse items","security":[{},{"Bearer":[]}],
    "parameters":[{"name":"q","in":"query","schema":{"type":"string"}}],
    "responses":{"200":{"content":{"application/json":{"schema":schema}}}}}
spec = {"openapi":"3.1.0","info":{"title":"Catalog","version":"1"},
    "servers":[{"url":"https://catalog.example.org"}],
    "paths":{"/items":{"get":operation},"/categories":{"get":{"summary":"Categories",
      "parameters":[{"name":"item","in":"query","required":True,"schema":{"type":"string"}}]}}}}

spec['components']={'securitySchemes':{'privateKey':{'type':'http','scheme':'bearer'}}}
spec['paths']['/my/connections']={'get':{'summary':'List Connections','security':[{'privateKey':[]}]}}
spec['paths']['/my/settings']={'put':{'summary':'Update settings','security':[{'privateKey':[]}]}}
with tempfile.TemporaryDirectory() as folder, sync_playwright() as playwright:
    key = secrets.token_hex(32)
    proc = subprocess.Popen([shutil.which('node'),'--input-type=module','-e',fixture,folder],
                            stdout=subprocess.PIPE, text=True, env={'TEST_KEY':key})
    try:
        origin = proc.stdout.readline().strip()
        assert origin.startswith('http://localhost:')
        browser = playwright.chromium.launch(executable_path=shutil.which('chromium') or shutil.which('google-chrome'))
        page = browser.new_page(viewport={'width':390,'height':850})
        errors = []
        page.on('pageerror',lambda exc: errors.append(str(exc)))
        page.on('dialog',lambda dialog: dialog.accept())
        page.goto(origin+'/#importer')
        page.fill('#login input[name=key]',key)
        page.click('#login button')

        def step(number):
            expect(page.locator('.journeyHeader [aria-current] span')).to_have_text(str(number))
            assert page.evaluate('document.body.scrollWidth<=innerWidth')

        step(1)
        page.click('#fileFallback summary')
        page.set_input_files('#import input[type=file]',{'name':'api.json','mimeType':'application/json',
                                                       'buffer':json.dumps(spec).encode()})
        page.click('#import button')
        step(2)
        page.goto(origin+'/#assistant')
        expect(page.locator('#aiModel')).to_have_value('')
        page.click('#aiAdd')
        page.fill('dialog input[name=apiKey]','dummy-test-only')
        page.locator('dialog input[name=apiKey]').blur()
        expect(page.locator('#aiChoices option').nth(1)).to_contain_text('Recommended')
        page.fill('#aiSearch','other')
        expect(page.locator('#aiChoices option')).to_have_count(2)
        page.select_option('dialog select[name=provider]','ollama')
        expect(page.locator('dialog input[name=apiKey]')).to_be_hidden()
        page.select_option('#aiChoices','sample:7b')
        page.fill('dialog input[name=key]',key)
        page.click('dialog button[type=submit]')
        expect(page.locator('#aiRemote')).to_be_visible()
        page.click('#aiBrowse')
        expect(page.locator('#aiChoices option').nth(1)).to_contain_text('sample:7b')
        page.click('dialog [data-action=close]')
        page.check('#aiRemote')
        page.fill('#aiGoal','List connections')
        expect(page.locator('#aiRemote')).not_to_be_checked()
        page.click('#aiRemove')
        page.fill('dialog input[name=key]',key)
        page.click('dialog button[type=submit]')
        expect(page.locator('#aiModel')).to_have_value('')
        expect(page.locator('#aiRemote')).to_be_hidden()
        page.click('#assistant button[type=submit]')
        expect(page.locator('.ai-card code')).to_contain_text('/my/connections')
        page.click('[data-mode=diagnose]')
        page.fill('#aiGoal','Why 403 No active published reads?')
        page.click('#assistant button[type=submit]')
        expect(page.locator('#aiResult')).to_contain_text('active agent')
        page.goto(origin+'/#importer')
        step(2)
        page.get_by_text('Add authenticated read',exact=True).click()
        expect(page.locator('.wf-op code')).to_have_text('/my/connections')
        expect(page.locator('#wfShare')).to_be_visible()
        expect(page.locator('#wfPropose')).to_be_hidden()
        page.goto(origin+'/#importer')
        page.get_by_text('Configure PUT',exact=True).click()
        expect(page.locator('.wf-op code')).to_have_text('/my/settings')
        expect(page.locator('#wfShare')).to_be_hidden()
        expect(page.locator('#wfPropose')).to_be_visible()
        page.goto(origin+'/#importer')
        page.click('#startover')
        step(1)
        page.click('#resume')
        page.click('[data-map="1"]')
        step(3)
        page.click('#back')
        page.click('[data-remove="0"]')
        page.click('[data-map="0"]')
        page.click('#next')
        step(3)
        page.check('[data-anonymous]')
        page.check('[data-param]')
        page.click('#next')
        step(4)
        expect(page.locator('[data-k=root]')).to_have_value('items')
        page.click('#next')
        step(4)
        page.click('[data-suggestion=title]')
        page.click('#back')
        expect(page.locator('[data-param]')).to_be_checked()
        page.click('#next')
        expect(page.locator('[data-k=columns]')).to_have_value('title')
        page.click('#next')
        step(5)
        page.click('#next')
        step(5)
        page.click('#back')
        page.click('.relatedLookup summary')
        page.select_option('[data-related=path]','/categories')
        page.select_option('[data-related=source]','title')
        page.fill('[data-related=fields]','category.label')
        page.fill('[data-related=output]','department')
        page.click('#next')
        step(4)
        page.check('[data-related-consent]')
        page.click('#next')
        step(5)
        page.fill('[data-sample=q]','blue')
        page.check('[data-consent]')
        page.click('[data-test]')
        expect(page.locator('[data-result]')).to_contain_text('Blue mug')
        expect(page.locator('[data-result]')).to_contain_text('Ceramics')
        expect(page.locator('[data-result]')).to_contain_text('department')
        assert 'hidden' not in page.locator('[data-result]').inner_text()
        page.click('#next')
        step(6)
        page.check('#publish [name=confirm]')
        page.click('#request-publication')
        page.click('[data-action=approve]')
        step(7)
        page.click('[data-chatgpt] summary')
        expect(page.locator('[data-chatgpt] code')).to_have_text(origin+'/mcp')
        expect(page.locator('[data-chatgpt]')).to_contain_text('OAuth')
        expect(page.locator('[data-chatgpt]')).to_contain_text('No matching active agent')
        page.click('[data-action=try]')
        expect(page.locator('h1')).to_have_text('Playground')
        page.goto(origin+'/#agents')
        page.locator('[data-action=new]').first.click()
        page.fill('#agent [name=name]', 'Private reader')
        page.locator('#agent [name=ids]').first.check()
        page.click('#agent button.primary')
        agent_key=page.locator('dialog code.key').inner_text()
        assert agent_key.startswith('anf_')
        page.reload()
        page.click('[data-chatgpt] summary')
        expect(page.locator('[data-chatgpt]')).to_contain_text('Private reader')
        page.get_by_text('Test ChatGPT connection',exact=True).click()
        expect(page.locator('dialog')).to_contain_text('tools available for authorization')
        page.locator('dialog [aria-label=Close]').click()
        page.goto(origin+'/#importer')
        page.click('#startover')
        page.click('#fileFallback summary')
        revel={'openapi':'3.1.0','info':{'title':'Revel'},'servers':[{'url':'https://revel-api.eh4.me'}],
               'paths':{'/api/events/':{'get':{}},'/api/events/{event_id}/tickets/tiers':{'get':{}},
                        '/api/events/{event_id}/checkout':{'post':{}}}}
        page.set_input_files('#import input[type=file]',{'name':'revel.json','mimeType':'application/json',
                                                        'buffer':json.dumps(revel).encode()})
        page.click('#import button')
        step(2)
        page.goto(origin+'/#assistant')
        page.click('#aiServices')
        expect(page.locator('#aiReview .ai-card')).to_have_count(3)
        page.fill('#serviceQuery','checkout')
        expect(page.locator('#serviceRows')).to_contain_text('Continue in Revel')
        page.click('#aiSave')
        expect(page.locator('dialog input[name=secret]')).to_have_count(0)
        expect(page.locator('dialog')).to_contain_text('Ticket options by event name')
        page.locator('dialog [aria-label=Close]').click()
        # Keep the browser handoff entirely local, including the callback.
        from urllib.parse import urlencode, urlsplit, parse_qs
        callback='https://chatgpt.com/connector_platform_oauth_redirect'
        cdp=page.context.new_cdp_session(page)
        cdp.on('Fetch.requestPaused',lambda event: cdp.send('Fetch.fulfillRequest',{
            'requestId':event['requestId'],'responseCode':200,
            'responseHeaders':[{'name':'Content-Type','value':'text/plain'}],'body':'RG9uZQ=='}))
        cdp.send('Fetch.enable',{'patterns':[{'urlPattern':'https://chatgpt.com/*'}]})
        page.goto(origin+'/oauth/authorize?'+urlencode({
            'client_id':'anf-chatgpt','response_type':'code','resource':origin+'/mcp',
            'state':'test','redirect_uri':callback,'code_challenge_method':'S256',
            'code_challenge':secrets.token_urlsafe(32)}))
        page.fill('input[name=key]',agent_key)
        page.click('button')
        expect(page.locator('form')).to_contain_text('Private reader')
        assert agent_key not in page.content()
        page.click('[name=approve]')
        page.wait_for_url(callback+'*',timeout=5000)
        query=parse_qs(urlsplit(page.url).query)
        assert query['iss']==[origin] and query['state']==['test'] and query['code']
        assert not errors,errors
        browser.close()
        print('Passed all seven steps with a local catalog fixture.')
    finally:
        proc.terminate()
        proc.wait(timeout=10)
