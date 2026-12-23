"""Clicks through the whole flow and checks the numbers. Needs: pip install playwright, and Google Chrome.
Run: python3 tests/click_through.py [url]     Scenarios are independent and run side by side."""
import pathlib, sys
from concurrent.futures import ProcessPoolExecutor
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = sys.argv[1] if len(sys.argv) > 1 else (ROOT / 'prototype' / 'index.html').as_uri()
OUT = ROOT / 'tests' / 'screenshots'; OUT.mkdir(exist_ok=True)

class T:
    def __init__(self, p): self.p, self.res = p, []
    def check(self, name, ok, got=''): self.res.append((name, bool(ok), str(got)))
    def txt(self): return self.p.inner_text('#app')
    def has(self, name, s): x = self.txt(); self.check(name, s in x, x[:500])
    def shot(self, f): self.p.screenshot(path=str(OUT / f), full_page=True)
    def act(self, a): self.p.click(f'[data-act={a}]'); self.p.wait_for_timeout(120)
    def send(self): self.act('send'); self.p.wait_for_timeout(1900)

def set_rule(p, b, t):
    txt, has, shot, act, send, check = t.txt, t.has, t.shot, t.act, t.send, t.check
    done = lambda: p.locator('#brief .dn').count()
    p.goto(URL); p.wait_for_timeout(500); shot('01_scan.png')
    has('scan headline', 'You have one rule, set up three different ways')
    act('adopt'); shot('02_edit.png')
    has('18 open', '18\ndates open'); has('44 closed', '44\ndates closed')
    has('A exception is honest', 'except on Channel A')
    has('rule can hold on', 'The rule can hold on 428 of 554 channel listings')
    # validation
    for d in ('5', '6'): p.click(f'[data-day="{d}"]')
    check('no days blocks review', p.is_disabled('[data-act=review]'))
    for d in ('5', '6'): p.click(f'[data-day="{d}"]')
    p.fill('#to', '2027-06-01'); p.dispatch_event('#to', 'change'); check('bad dates block review', p.is_disabled('[data-act=review]'))
    p.fill('#to', '2027-08-31'); p.dispatch_event('#to', 'change')

def send_and_fix(p, b, t):
    txt, has, shot, act, send, check = t.txt, t.has, t.shot, t.act, t.send, t.check
    done = lambda: p.locator('#brief .dn').count()
    p.goto(URL); p.wait_for_timeout(400)
    act('adopt')
    act('review'); shot('03_review.png')
    has('tests before sending', '17 of 20 results are what you want'); has('skips explained', '46 combinations are skipped on purpose')
    send(); shot('04_home.png')
    has('home headline', 'The rule holds on 421 of 554 channel listings'); has('7 failures', '7 listings on Channel C need attention')
    has('not listed is calm', '46 combinations aren’t counted')
    # drawer
    p.click('[data-cell="city:D"]'); p.wait_for_timeout(100); p.screenshot(path=str(OUT / '05_drawer.png'))
    has('not listed in drawer', 'Not an error, nothing to do'); p.keyboard.press('Escape'); check('esc closes drawer', p.locator('.drawer').count() == 0)
    # fixes: partial retry
    p.click('[data-fix="timeout:retry:all"]'); has('retry is partial', '5 listings on Channel C need attention')
    p.click('[data-fix="timeout:retry:all"]'); p.click('[data-fix="signin:fixed:all"]'); p.click('[data-fix="paused:queued:all"]')
    has('all handled', 'Nothing needs your attention'); has('after fixes', 'The rule holds on 426 of 554')
    act('simD'); has('alert shown', 'A Channel D booking arrives on a closed day'); has('wrong-day count', 'went live: 1.'); act('task')
    for f in ('tests', 'find', 'log'): p.click(f'[data-fold="{f}"]')
    has('paused is not a hole', '17 of 20 results are what you want'); p.fill('#q', '063'); p.wait_for_timeout(50); check('finder', 'Waiting for listing' in p.inner_text('#list')); shot('06_home_open.png')

def change_close_undo(p, b, t):
    txt, has, shot, act, send, check = t.txt, t.has, t.shot, t.act, t.send, t.check
    done = lambda: p.locator('#brief .dn').count()
    p.goto(URL); p.wait_for_timeout(400)
    act('adopt'); act('review'); send()
    for x in ('timeout:retry', 'timeout:retry', 'signin:fixed', 'paused:queued'): p.click(f'[data-fix="{x}:all"]')
    # change: add Sundays
    act('edit'); p.click('[data-day="0"]'); act('review'); shot('07_change.png')
    has('9 dates open', '9\ndates open up'); has('A minimum restored', 'Your own minimum stay goes back on the 9 dates')
    has('changed booking', 'A Sunday arrival'); send(); has('version 2', 'version 2')
    # close D
    act('closeD'); has('cost of closing', '126 listings go off sale on Channel D for 62 nights'); send(); has('D on its way', '126 on their way')
    p.wait_for_timeout(7300); has('D confirmed', 'The rule holds on 552 of 554'); shot('08_closed.png')
    # undo
    act('undo'); has('undo previews', 'Open the blocked nights again'); send(); has('undo done', 'The rule holds on 426 of 554')
    check('all five parts of the brief', done() == 5, done())

def scale_and_remove(p, b, t):
    txt, has, shot, act, send, check = t.txt, t.has, t.shot, t.act, t.send, t.check
    done = lambda: p.locator('#brief .dn').count()
    p.goto(URL); p.wait_for_timeout(400)
    act('adopt'); act('review'); send()
    for x in ('timeout:retry', 'timeout:retry', 'signin:fixed', 'paused:queued'): p.click(f'[data-fix="{x}:all"]')
    act('edit'); p.click('[data-day="0"]'); act('review'); send()
    # scale
    p.click('[data-n="500"]'); p.wait_for_timeout(100); shot('09_500.png')
    has('500 joined', '500 listings'); has('still three groups', '13 listings on Channel C need attention'); check('three fix groups', p.locator('.fx').count() == 3)
    p.click('[data-n="150"]')
    # remove
    act('edit'); act('remove'); has('remove restores', 'Your own minimum stay on 35 dates'); shot('10_remove.png'); send(); has('back to scan', 'set up three different ways')

def scope_and_reload(p, b, t):
    txt, has, shot, act, send, check = t.txt, t.has, t.shot, t.act, t.send, t.check
    done = lambda: p.locator('#brief .dn').count()
    p.goto(URL); p.wait_for_timeout(400)
    # group scope, one channel off, back button
    act('adopt'); p.select_option('#scope', 'beach'); p.uncheck('[data-chk="A"]'); act('review'); has('A not sent', 'Not sent. Your choice'); p.go_back(); p.wait_for_timeout(100); has('back keeps draft', 'Guests on Channel A can arrive on any day')
    act('review'); send(); has('beach only', 'Beach houses · version'); p.reload(); p.wait_for_timeout(300); has('reload keeps state', 'Beach houses · version')
    p.click('a[href="#about"]'); p.wait_for_timeout(100); shot('11_about.png'); p.click('[data-act=reset]'); p.wait_for_timeout(100); has('reset', 'set up three different ways')

def mobile(p, b, t):
    txt, has, shot, act, send, check = t.txt, t.has, t.shot, t.act, t.send, t.check
    done = lambda: p.locator('#brief .dn').count()
    # mobile
    m = b.new_page(viewport={'width': 390, 'height': 800}); m.goto(URL); m.wait_for_timeout(300)
    for i, step in enumerate([None, 'adopt', 'review', 'send']):
        if step: m.click(f'[data-act={step}]'); m.wait_for_timeout(1900 if step == 'send' else 150)
        w = m.evaluate('document.documentElement.scrollWidth-innerWidth'); check(f'mobile no overflow {step}', w <= 0, w)
        m.screenshot(path=str(OUT / f'm{i}.png'), full_page=True)

def run(name):
    errs = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome'); p = b.new_page(viewport={'width': 1440, 'height': 900}); t = T(p)
        p.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'ERR_' not in m.text else None)
        p.on('pageerror', lambda e: errs.append(str(e)))
        try: globals()[name](p, b, t)
        except Exception as e: t.check(name + ' ran to the end', False, e)
        b.close()
    return name, t.res, errs

if __name__ == '__main__':
    names = ['set_rule', 'send_and_fix', 'change_close_undo', 'scale_and_remove', 'scope_and_reload', 'mobile']
    n = bad = 0; errs = []
    with ProcessPoolExecutor(3) as ex:
        for name, res, e in ex.map(run, names):
            print(name + ':', sum(r[1] for r in res), 'of', len(res)); n += len(res); errs += e
            for r in res:
                if not r[1]: bad += 1; print('  FAIL', r[0], '| got:', r[2])
    print(f'{n - bad} of {n} checks passed. errors: {errs}')
    sys.exit(1 if bad or errs else 0)
