"""Compares Lounge with standard Jellyfin on a real server: what each costs the browser. Needs: pip install playwright psutil.
Changes nothing on the server. Run it from an empty folder of its own, as it keeps its profile and results there.
  python compare.py signin                      opens a window to sign in once; the profile stays in this folder
  python compare.py run <label> [folder] [runs] stock, default, accessible. folder: Lounge's files in place of the server's
Answers of the server are changed only on their way into this window: the account's own settings are neither read nor written."""
import json, os, pathlib, re, statistics, subprocess, sys, time
import psutil
from playwright.sync_api import sync_playwright

HERE = pathlib.Path.cwd()
AT = os.environ.get('AT', 'http://localhost:8096')
PROFILE = HERE / 'profile'
WIN = os.name == 'nt'
ARGS = os.environ.get('ARGS', '').split()
READY = {'stock': '.homeSectionsContainer .card', 'lounge': '#lounge .cap h2, #lounge .tile'}


def open_window(p):
    return p.chromium.launch_persistent_context(str(PROFILE), headless=bool(os.environ.get('HEADLESS')), viewport={'width': 1600, 'height': 900}, args=ARGS)


def joined(root, name):
    root = pathlib.Path(root)
    kind = 'app' if name == 'lounge.js' else 'styles'
    parts = list((root / 'core/page' / kind).glob('*')) + [f for f in root.glob('modules/*/page/*') if f.suffix == ('.js' if kind == 'app' else '.css')]
    text = ''.join(f.read_text(encoding='utf-8') for f in sorted(parts, key=lambda f: f.stem))
    return "(function () {\n'use strict';\n" + text + '})();\n' if kind == 'app' else text


def serve(ctx, who, folder):
    def files(route):
        name = route.request.url.split('/files/')[1].split('?')[0]
        if who == 'stock':
            return route.fulfill(content_type='text/javascript', body='')
        if not folder or name not in ('lounge.js', 'lounge.css', 'start.js', 'tank.js', 'moves.js', 'sounds.js'):
            return route.continue_()
        body = joined(folder, name) if name.startswith('lounge') else (pathlib.Path(folder) / 'core/page' / name).read_text(encoding='utf-8')
        route.fulfill(content_type='text/css' if name.endswith('css') else 'text/javascript', body=body, headers={'cache-control': 'max-age=3600'})

    def me(route):
        said = route.fetch().json()
        said.update(Enabled=True, DesktopAppOnly=False, Theme=who, Mine={'Stamp': 0, 'Settings': {'theme': who, 'looks': {}}})
        route.fulfill(json=said)

    ctx.route('**/Lounge/files/**', files)
    # Jellyfin measures the speed of the line with files of some megabytes whenever it likes, which would look like a cost.
    ctx.route('**/Playback/BitrateTest**', lambda r: r.fulfill(body=b'0' * 1000))
    ctx.route('**/Lounge/Me', me)
    ctx.route('**/Lounge/Settings/**', lambda r: r.fulfill(json={'Stamp': 0, 'Settings': {'theme': who, 'looks': {}}}))


def processes():
    out = []
    for c in psutil.Process().children(recursive=True):
        try:
            line = c.cmdline()
            if 'chrom' not in c.name().lower():
                continue
            kind = next((a[7:] for a in line if a.startswith('--type=')), 'browser')
            t, m = c.cpu_times(), c.memory_full_info()
            out.append((c.pid, kind if kind in ('renderer', 'gpu-process') else 'other', t.user + t.system, (m.private if WIN else m.pss) / 1e6))
        except psutil.Error:
            pass
    return out


def total(which):
    o = {'all': 0, 'renderer': 0, 'gpu-process': 0}
    for p in processes():
        o['all'] += p[which]
        if p[1] in o:
            o[p[1]] += p[which]
    return o


def gpu(seconds):
    """Percent of the graphics card's 3D engine that this browser uses, from Windows' own counters."""
    if not WIN:
        time.sleep(seconds)
        return None
    pids = '|'.join(str(p[0]) for p in processes())
    ps = ("$s=(Get-Counter '\\GPU Engine(*engtype_3D)\\Utilization Percentage' -SampleInterval 1 -MaxSamples %d -ErrorAction SilentlyContinue);"
          "$m=$s|%%{($_.CounterSamples|?{$_.InstanceName -match 'pid_(%s)_'}|measure CookedValue -Sum).Sum};"
          "($m|measure -Average).Average.ToString([cultureinfo]::InvariantCulture)") % (seconds, pids)
    said = subprocess.run(['powershell', '-NoProfile', '-Command', ps], capture_output=True, text=True).stdout.strip()
    return round(float(said), 2) if re.match(r'^[\d.]+$', said) else None


def once(p, who, folder):
    ctx = open_window(p)
    out = {}
    try:
        serve(ctx, who, folder)
        page = ctx.pages[0]
        if os.environ.get('TANK'):  # the moving background, also without a graphics card
            page.add_init_script('window.LoungeTankAnyway = true')
        cdp = ctx.new_cdp_session(page)
        cdp.send('Performance.enable')
        cdp.send('Network.enable')
        net = {'mb': 0}
        cdp.on('Network.loadingFinished', lambda e: net.update(mb=net['mb'] + e['encodedDataLength'] / 1e6))
        stock = who == 'stock'
        metrics = lambda: {m['name']: m['value'] for m in cdp.send('Performance.getMetrics')['metrics']}

        def step(name, act):
            a, t, b = total(2), time.time(), net['mb']
            g = act()
            c = total(2)
            took = time.time() - t
            out[name] = {'s': round(took, 1), **{k: round(c[k] - a[k], 2) for k in a}, 'percent': round((c['all'] - a['all']) / took * 100, 1), 'mb': round(net['mb'] - b, 2)}
            if g is not None:
                out[name]['gpu3d'] = g

        def memory(name):
            m = {k: round(v) for k, v in total(3).items()}
            for _ in range(2):
                cdp.send('HeapProfiler.collectGarbage')
            out[name] = {**m, 'heap': round(metrics()['JSHeapUsedSize'] / 1e6, 1)}

        def home():
            page.goto(AT + '/web/#/home')
            page.reload()
            page.locator(READY['stock' if stock else 'lounge']).first.wait_for(timeout=60000)
            page.wait_for_timeout(5000)

        def films():
            if stock:
                page.locator('.homeSectionsContainer .card .cardImageContainer').first.click()
                page.wait_for_timeout(3000)
            else:
                page.locator('#lounge .side .row.big').nth(2).click()
                page.wait_for_timeout(3000)

        def scroll():
            page.mouse.move(900, 450)
            for _ in range(50):
                page.mouse.wheel(0, 300)
                page.wait_for_timeout(60)
            page.wait_for_timeout(1500)

        def hash_to(h, ms):
            page.evaluate('h => { location.hash = h }', h)
            page.wait_for_timeout(ms)

        # What this window remembers of the theme before must not count for this one.
        page.goto(AT + '/web/')
        page.evaluate("() => Object.keys(localStorage).filter((k) => k.startsWith('lounge-')).forEach((k) => localStorage.removeItem(k))")
        home()  # fills the cache, so that every way is measured as a second visit
        step('open', home)
        step('idle', lambda: gpu(8))
        memory('memory')
        step('films', films)
        step('scroll', scroll)
        step('leave', lambda: hash_to('#/mypreferencesmenu', 2500))
        step('away', lambda: gpu(6))
        step('return', lambda: hash_to('#/home', 4000))
        memory('memoryEnd')
        out['renderer_name'] = page.evaluate("()=>{const g=document.createElement('canvas').getContext('webgl');const d=g&&g.getExtension('WEBGL_debug_renderer_info');return d?g.getParameter(d.UNMASKED_RENDERER_WEBGL):null}")
    finally:
        ctx.close()
    return out


def main():
    what = sys.argv[1]
    with sync_playwright() as p:
        if what == 'signin':
            ctx = open_window(p)
            page = ctx.pages[0]
            ctx.route('**/Lounge/files/**', lambda r: r.fulfill(content_type='text/javascript', body=''))
            page.goto(AT + '/web/')
            page.wait_for_function('() => window.ApiClient && ApiClient.getCurrentUserId && ApiClient.getCurrentUserId() && ApiClient.accessToken()', timeout=0)
            page.wait_for_timeout(3000)
            ctx.close()
            print('signed in')
            return
        label, folder, runs = sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != '-' else None), int(sys.argv[4]) if len(sys.argv) > 4 else 3
        for who in os.environ.get('WHO', 'stock,default,accessible').split(','):
            all_runs = [once(p, who, folder) for _ in range(runs)]
            (HERE / f'{label}-{who}.json').write_text(json.dumps(all_runs))
            print('==', label, who, all_runs[0]['renderer_name'])
            for k, v in all_runs[0].items():
                if isinstance(v, dict):
                    print(' ', k.ljust(10), ' '.join(f"{n}={statistics.median([r[k][n] for r in all_runs if r[k].get(n) is not None] or [0]):g}" for n in v))


main()
