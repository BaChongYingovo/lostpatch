"""Optional offline smoke test. Build first, then run with Playwright for Python."""
import json
import os
import subprocess
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
url = (root / 'dist' / 'index.html').as_uri()
demo = json.loads(subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import {example} from './src/demo.mjs'; console.log(JSON.stringify(example().map(x=>[x.name,new TextDecoder().decode(x.data)])))"
], cwd=root))
before = json.loads(demo[1][1].splitlines()[1])['toolUseResult']['originalFile']

def log(name, content):
    return dict(name=name, mimeType='application/x-ndjson', buffer=content.encode())

def write(path, body):
    return '\n'.join(json.dumps(r) for r in [
        dict(type='tool/call', data=dict(name='write', callId='w', arguments=dict(file_path=path,content=body))),
        dict(type='tool/result', data=dict(message=dict(isError=False,toolCallId='w')))])+'\n'

def check(browser, width, locale):
    ctx = browser.new_context(offline=True, accept_downloads=True, locale=locale,
                              viewport=dict(width=width,height=860))
    page=ctx.new_page()
    page.set_default_timeout(4000)
    requests,errors=[],[]
    page.on('request',lambda req: requests.append(req.url) if req.url.startswith(('http:','https:')) else None)
    page.on('pageerror',lambda err: errors.append(str(err)))
    page.on('dialog',lambda dialog: (errors.append('unexpected dialog'),dialog.dismiss()))
    page.goto(url)
    find=page.locator
    expect(find('#versions button')).to_have_count(4)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert find('#code .add').count()==6 and find('#code .del').count()==1
    assert find('#code').evaluate('(e) => e.scrollWidth <= e.clientWidth + 1')
    if os.environ.get('CAPTURE'):
        where=Path(os.environ['CAPTURE']) / (locale+'-'+str(width)+'.png')
        page.screenshot(path=where,full_page=True)
    find('#guide').click()
    expect(find('#about')).to_be_visible()
    find('#close').click()
    find('#lang').click()
    find('#plain').click()
    assert not find('#code .del').count()
    find('#versions button').nth(0).click()
    expect(find('#code')).to_contain_text('return 0')
    find('#versions button').nth(2).click()
    expect(find('#code')).to_contain_text('shipping')
    with page.expect_download() as d:
        find('#save').click()
    assert d.value.path().read_bytes()==before.encode()
    find('#filter').fill('tax.ts')
    expect(find('#status')).to_have_class('warn')
    expect(find('#part')).to_be_visible()
    expect(find('#code')).to_contain_text('return 5')
    with page.expect_download() as piece:
        find('#save').click()
    assert piece.value.suggested_filename.endswith('.fragment.txt')
    assert piece.value.path().read_bytes()==b'return 5'
    find('#part').select_option('all')
    expect(find('#code')).to_contain_text('return 0')
    find('#filter').fill('coupon.ts')
    expect(find('#versions button')).to_have_count(1)
    expect(find('#versions b')).to_have_text('Before delete' if locale.startswith('zh') else '删除前')
    expect(find('#status')).to_contain_text('Codex')
    expect(find('#part')).to_be_hidden()
    with page.expect_download() as recovered:
        find('#save').click()
    assert recovered.value.path().read_bytes()==b'export const coupon = (price: number) => Math.max(0, price - 10)\n'
    find('#filter').fill('missing')
    expect(find('#save')).to_be_disabled()
    expect(find('#again')).to_be_visible()
    find('#picker').set_input_files([log(name,data) for name,data in demo])
    expect(find('#clear')).to_be_visible()
    expect(find('#filter')).to_have_value('missing')
    expect(find('#save')).to_be_disabled()
    find('#filter').fill('')
    expect(find('#versions button')).to_have_count(4)
    # A filename should be enough even across different session dates.
    find('#filter').fill('invoice.ts')
    find('#again').click()
    expect(find('#needle')).to_have_value('invoice.ts')
    with tempfile.TemporaryDirectory() as tmp:
        folder=Path(tmp)
        for i in range(12):
            child=folder / '2026' / '02' / f'{i+1:02d}'
            child.mkdir(parents=True)
            text=write('/app/src/invoice.ts','correct file 🌿') if i==7 else write('/else/other.ts','unrelated')
            (child/'session.jsonl').write_text(text,encoding='utf8')
        (folder/'ignore.txt').write_text(write('/app/src/invoice.ts','wrong file'),encoding='utf8')
        with page.expect_file_chooser() as chooser:
            find('#choose-folder').click()
        chooser.value.set_files(folder)
        expect(find('#code')).to_contain_text('correct file')
        expect(find('#summary')).to_contain_text('12')
        expect(find('#files option')).to_have_count(1)
        expect(find('#versions button')).to_have_count(1)
        expect(find('#source')).to_contain_text('08/session.jsonl')
        expect(find('#rescan')).to_contain_text('invoice.ts')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        with page.expect_download() as d:
            find('#save').click()
        assert d.value.path().read_bytes()=='correct file 🌿'.encode()
        find('#rescan').click()
        find('#needle').fill('absent.ts')
        with page.expect_file_chooser() as chooser:
            find('#choose-folder').click()
        chooser.value.set_files(folder)
        expect(find('#again')).to_be_visible()
        expect(find('#summary')).to_contain_text('12')
        expect(find('#files option')).to_have_count(0)
        expect(find('#save')).to_be_disabled()
        expect(find('#code')).not_to_contain_text('.jsonl.zst')
        no_logs=folder/'empty'
        no_logs.mkdir()
        (no_logs/'not-a-session.txt').write_text(write('/app/absent.ts','not JSONL'),encoding='utf8')
        find('#again').click()
        with page.expect_file_chooser() as chooser:
            find('#choose-folder').click()
        chooser.value.set_files(no_logs)
        expect(find('#code')).to_contain_text('.jsonl.zst')
        expect(find('#save')).to_be_disabled()
        find('#clear').click()
        expect(find('#versions button')).to_have_count(4)
        expect(find('#filter')).to_have_value('')
    # Neither the filename nor any content should be interpreted as HTML.
    literal='</script><img src="https://example.invalid/x" onerror="alert(1)">\n🪐星空'
    rows=write('/work/one/page.ts',literal)+'bad json\n'+write('/work/two/page.ts','other')
    find('#picker').set_input_files(log('payload.jsonl',rows))
    expect(find('#code')).to_contain_text('星空')
    expect(find('#notice')).to_be_visible()
    expect(find('#desk img')).to_have_count(0)
    expect(find('#files option')).to_have_count(2)
    with page.expect_download() as d:
        find('#save').click()
    assert d.value.path().read_bytes()==literal.encode()
    assert d.value.suggested_filename.endswith('.txt')
    find('#files').select_option(index=1)
    expect(find('#code')).to_contain_text('other')
    # A DSH archive can consist of many separate Zstandard frames.
    data=write('/book/answer.md','before 🪐\n')+write('/book/answer.md','after 🪐\n')
    encode="""const z=require('node:zlib'),s=require('node:fs').readFileSync(0);
    if (!z.zstdCompressSync) process.exit(3);
    for (let i=0;i<s.length;i+=91)process.stdout.write(z.zstdCompressSync(s.subarray(i,i+91)))"""
    compressed=subprocess.run(['node','-e',encode],input=data.encode(),capture_output=True)
    if compressed.returncode!=3:
        assert compressed.returncode==0
        find('#picker').set_input_files(dict(name='demo.v4.jsonl.zstd',mimeType='application/zstd',buffer=compressed.stdout))
        expect(find('#desk')).to_have_attribute('aria-busy','false')
        expect(find('#versions button')).to_have_count(2)
        expect(find('#code')).to_contain_text('after 🪐')
        find('#versions button').nth(1).click()
        expect(find('#code')).to_contain_text('before 🪐')
    find('#clear').click()
    expect(find('#clear')).to_be_hidden()
    expect(find('#versions button')).to_have_count(4)
    if width==1360:
        # Hold a stream briefly so the loading and cancellation states are deterministic.
        page.evaluate("""() => {
          const original=File.prototype.stream
          File.prototype.stream=function(){
            const s=original.call(this)
            return s.pipeThrough(new TransformStream({async transform(chunk,ctrl){
              await new Promise(resolve=>setTimeout(resolve,150))
              ctrl.enqueue(chunk)
            }}))
          }
        }""")
        find('#picker').set_input_files(log('slow.jsonl',write('/scratch/stale.ts','stale result')))
        expect(find('#desk')).to_have_attribute('aria-busy','true')
        expect(find('#again')).to_have_count(0)
        find('#clear').click()
        expect(find('#desk')).to_have_attribute('aria-busy','false')
        expect(find('#versions button')).to_have_count(4)
        find('#picker').set_input_files(log('fresh.jsonl',write('/scratch/fresh.ts','fresh result')))
        expect(find('#code')).to_contain_text('fresh result')
        expect(find('#files option')).to_have_count(1)
    assert not requests and not errors, (requests, errors)
    ctx.close()
    print('Passed offline',width,locale)

with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,channel=os.environ.get('BROWSER_CHANNEL') or None)
    try:
        for w,lang in [(1360,'en-US'),(1280,'zh-CN'),(390,'en-US'),(340,'zh-CN')]:
            check(browser,w,lang)
    finally:
        browser.close()
