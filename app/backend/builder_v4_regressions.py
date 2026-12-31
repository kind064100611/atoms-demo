"""V4 deterministic fixtures/regressions. Disposable storage only; never run on live projects."""
import json
from types import SimpleNamespace

import httpx

from builder_regressions import CONTROL, REPORT
from routers import builder as b
from services.builder_context import active_context
from services.builder_versions import validate_change

SEP_JS = "document.getElementById('label').addEventListener('click',function(){});"
TILE_JS = ("function App(){const s=React.useState(false),on=s[0],set=s[1];const h=React.createElement;"
           "return h('div',{className:on?'tile on':'tile',onClick:function(){set(!on)}})}")
NOTE = 'Restored revision 1. Use this source as the base, not superseded changes.'


def setup(fixture, bundle, form, js):
    original = fixture.gentxt
    captured = []

    async def respond(self, req):
        ctx = json.loads(req.messages[1].content)
        text = ctx['request']
        planning = req.max_tokens == 900
        captured.append((planning, ctx))
        chain = (ctx.get('clarification') or {}).get('chain') or []
        if planning:
            if text == 'Keyboard Enter only' and len(chain) == 1:
                return SimpleNamespace(content=json.dumps(dict(outcome='clarification', question='Which records?')))
            if text == 'Archived records only' and len(chain) == 2:
                return SimpleNamespace(content=json.dumps(dict(outcome='ready', overview='Build', interactions='Test', persistence='Keep rows')))
            return await original(self, req)
        react = lambda label: bundle('<div id="root"></div>', CONTROL.replace('Count', label))
        if text == 'Add vanilla ice cream to the dessert menu':
            data = react('Scoop') if ctx['framework'] == 'react' else bundle(form, js + '\nconst note="dessert";')
        elif text == 'Make this form react to validation errors':
            data = react('Check') if ctx['framework'] == 'react' else bundle(form, js + '\nconst note="validation";')
        elif text in ('Switch to React', '使用 React', 'React'):
            data = react('Count')
        elif text in ('Use plain JavaScript without using React', '用原生 JavaScript，不要 React'):
            data = bundle(form, js + '\nconst note=' + json.dumps(text) + ';')
        elif text == 'Separator old':
            data = bundle('<div><p id="label"><span>A</span>\n<span>B</span></p></div>', SEP_JS)
        elif text == 'Separator new':
            data = bundle('<div><p id="label"><span>A</span><span>B</span></p></div>', SEP_JS)
        elif text == 'Separator indent':
            data = bundle('<div>\n  <p id="label"><span>A</span><span>B</span></p>\n</div>', SEP_JS)
        elif text == 'Hidden control':
            data = react('Count')
            data['files']['styles.css'] += 'body{display:none}'
        elif text == 'Painted tile':
            data = bundle('<div id="root"></div>', TILE_JS)
            data['files']['styles.css'] += '.tile{width:50px;height:50px;background:#e11d48;cursor:pointer}.tile.on{background:#16a34a}'
        elif text == 'Archived records only':
            data = bundle(form + '<p>Archived records only</p>', js + '\nconst note="archived";')
        else:
            return await original(self, req)
        return SimpleNamespace(content=json.dumps(data))

    fixture.gentxt = respond
    return captured


async def checks(url, captured, bundle, form, js):
    failures = []

    def check(label, ok):
        print(label, 'PASS' if ok else 'FAIL', flush=True)
        if not ok:
            failures.append(label)

    def accepted(old, new):
        try:
            validate_change({'files': old}, new, 'vanilla', False)
            return True
        except ValueError as exc:
            if 'Source unchanged' in str(exc):
                return False
            raise

    # V4-01: rendered whitespace is significant; pure indentation is not.
    old = bundle('<p><span>A</span>\n<span>B</span></p>', js)['files']
    new = {**old, 'index.html': old['index.html'].replace('<span>A</span>\n<span>B</span>', '<span>A</span><span>B</span>')}
    check('V4-01 inline separator accepted', accepted(old, new))
    ind1 = bundle('<div>\n  <p>Hello world</p>\n</div>', js)['files']
    ind2 = {**ind1, 'index.html': ind1['index.html'].replace('<div>\n  <p>Hello world</p>\n</div>', '<div><p>Hello world</p></div>')}
    check('V4-01 indentation-only rejected', not accepted(ind1, ind2))
    check('V4-01 identical rejected', not accepted(old, old))

    # V4-05 direct context checks: structured metadata is authoritative.
    v1 = bundle(form + '<p>feature A</p>', js)
    v2 = bundle(form + '<p>normal</p>', js + '\nconst b=2;')
    project = dict(id='x', idea='feature A', revision=2, versions=[v1, dict(v2, parent_revision=1)], messages=[
        dict(state='saved', revision=1, request='feature A', plan={'overview': 'A'}),
        dict(state='saved', revision=2, request=NOTE, plan={'overview': 'Confirmed ordinary plan'})])
    reqs, _ = active_context(project, 2)
    check('V4-05 structured ordinary note kept', len(reqs) == 2 and any(r.get('plan', {}).get('overview') == 'Confirmed ordinary plan' for r in reqs))
    structured_restore = dict(project, revision=3, versions=[v1, dict(v2, parent_revision=1), dict(v1, parent_revision=1, restored_from=1)], messages=[
        *project['messages'], dict(state='saved', revision=3, request=NOTE, plan={'overview': 'Restore'})])
    reqs, _ = active_context(structured_restore, 3)
    check('V4-05 structured restore excludes superseded', [r.get('request') for r in reqs] == ['feature A'])
    legacy_restore = dict(project, revision=3, versions=[v1, v2, v1], messages=[
        dict(state='saved', revision=1, request='feature A', plan={'overview': 'A'}),
        dict(state='saved', revision=2, request='feature B', plan={'overview': 'B'}),
        dict(state='saved', revision=3, request=NOTE, plan={'overview': 'Restore'})])
    reqs, _ = active_context(legacy_restore, 3)
    check('V4-05 legacy restore heuristic', [r.get('request') for r in reqs] == ['feature A'])

    async with httpx.AsyncClient(base_url=url + '/api/v1/builder/') as client:
        async def post(route, **values):
            r = await client.post(route or url + '/api/v1/builder', json=values)
            r.raise_for_status()
            return r.json()

        async def seed(name, react=False, body=None):
            version = dict(bundle('<div id="root"></div>', CONTROL), framework='react') if react else bundle(form + '<p>A</p>', js)
            p = dict(id=name, title=name, idea='Build an app', revision=1, versions=[version],
                     messages=[dict(state='saved', revision=1, request='Build an app', events=[])],
                     requirements=[dict(request='Build an app')])
            if body:
                p = body(p)
            async with b.store(True) as db:
                db.add(b.Project(user_id='test-a', project_key=name, title=name, body=json.dumps(p)))
            return (await client.get(name)).json()

        await seed('v4-react', react=True)
        t = await post('v4-react/plan', text='Add vanilla ice cream to the dessert menu', revision=1)
        check('V4-02 dessert preserves react', t['framework'] == 'react' and t['state'] == 'planned')
        await seed('v4-van')
        t = await post('v4-van/plan', text='Make this form react to validation errors', revision=1)
        check('V4-02 validation keeps vanilla', t['framework'] == 'vanilla' and t['state'] == 'planned')
        await seed('v4-without')
        t = await post('v4-without/plan', text='Use plain JavaScript without using React', revision=1)
        check('V4-02 without using React -> vanilla', t['framework'] == 'vanilla' and t['state'] == 'planned')

        async def lifecycle(name, steps, react=False):
            await seed(name, react=react)
            rev = 1
            for text, framework in steps:
                t = await post(name + '/plan', text=text, revision=rev)
                await post(name + '/generate', revision=rev, job=t['job'])
                s = await post(name + '/startup', revision=rev, job=t['job'], started=True)
                rev = s['revision']
                if s['artifact']['framework'] != framework or s['history'][-1]['framework'] != framework:
                    return False
            return True

        check('V4-02 English switches persisted', await lifecycle('v4-en', [('Use React', 'react'), ('Switch to vanilla JS without React', 'vanilla')]))
        check('V4-02 Chinese switches persisted', await lifecycle('v4-zh', [('使用 React', 'react'), ('用原生 JavaScript，不要 React', 'vanilla')]))
        check('V4-02 Chinese React→vanilla', await lifecycle('v4-zh2', [('用原生 JavaScript，不要 React', 'vanilla')], react=True))

        # V4-04: ordered two-question chain reaches planning and generation.
        await seed('v4-chain')
        start = len(captured)
        await post('v4-chain/plan', revision=1, text='Fix Add', repair=REPORT)
        t1 = await post('v4-chain/plan', revision=1, text='Keyboard Enter only')
        t2 = await post('v4-chain/plan', revision=1, text='Archived records only')
        gen = await post('v4-chain/generate', revision=1, job=t2['job'])
        await post('v4-chain/startup', revision=1, job=t2['job'], started=True)
        reqs = captured[start:]
        chain = [{'question': 'Which entry method?', 'answer': 'Keyboard Enter only'},
                 {'question': 'Which records?', 'answer': 'Archived records only'}]
        relevant = [c for p, c in reqs if not p or (c.get('clarification') or {}).get('chain')]
        first_plan = next(c for p, c in reqs if p and (c.get('clarification') or {}).get('chain'))
        check('V4-04 two-question ordered chain', t1['state'] == 'question' and t2['state'] == 'planned' and len(relevant) == 3
              and first_plan['clarification']['original'] == 'Fix Add' and first_plan['clarification']['chain'] == chain[:1]
              and first_plan['repair'] == REPORT
              and all(c['clarification']['original'] == 'Fix Add' and c['clarification']['chain'] == chain
                      and c['repair'] == REPORT for c in relevant[1:])
              and all(c['clarification']['chain'] == chain for p, c in reqs if not p))

        # V4-05: ordinary revision whose request happens to equal the legacy restore note.
        def ordinary(p):
            a, bversion = bundle(form + '<p>feature A</p>', js), dict(bundle(form + '<p>normal</p>', js + '\nconst feature="B";'), parent_revision=1)
            p.update(revision=2, versions=[a, bversion], messages=[
                dict(state='saved', revision=1, request='feature A', plan={'overview': 'A'}),
                dict(state='saved', revision=2, request=NOTE, plan={'overview': 'Confirmed ordinary plan'})])
            return p

        await seed('v4-note', body=ordinary)
        start = len(captured)
        await post('v4-note/plan', revision=2, text='Color only')
        plan_ctx = next(c for p, c in captured[start:] if p)
        check('V4-05 HTTP active requirement kept', any(r.get('plan', {}).get('overview') == 'Confirmed ordinary plan' for r in plan_ctx['requirements'])
              and any(r.get('request') == NOTE for r in plan_ctx['recent']))
    return failures


def after_browser(captured):
    """Assert the final model inputs for the three UI clarification scenarios."""
    failures = []

    def check(label, ok):
        print(label, 'PASS' if ok else 'FAIL', flush=True)
        if not ok:
            failures.append(label)

    pairs = [c for p, c in captured if c['request'] == 'Enter']
    check('V4-04 UI three clarification replies reached planning and generation', len(pairs) == 6)
    if len(pairs) != 6:
        return failures
    expected = ['Fix Add', 'A saved task', None]
    for i, want in enumerate(expected):
        planning, generation = pairs[i * 2], pairs[i * 2 + 1]
        repair = planning.get('repair')
        check(f'V4-04 UI scenario {i} inherited repair', (repair is None and want is None) or
              (isinstance(repair, dict) and repair.get('expected') == want and planning.get('repair') == generation.get('repair')))
        for ctx in (planning, generation):
            clar = ctx.get('clarification') or {}
            if not (clar.get('original') == 'Fix Add' and clar.get('chain') == [{'question': 'Which entry method?', 'answer': 'Enter'}]):
                check(f'V4-04 UI scenario {i} clarification chain', False)
                break
        else:
            check(f'V4-04 UI scenario {i} clarification chain', True)
    return failures
