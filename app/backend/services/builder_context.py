"""Resolve framework requests and reconstruct active revision ancestry."""
import re
from typing import Literal

Intent = Literal['preserve','switch-react','switch-vanilla','clarify']
REACT_CORE = r'react(?:\.?js)?'
VANILLA_TECH = r'(?:vanilla\s+(?:js|javascript)|(?:plain|native)\s+(?:js|javascript)|(?:原生|纯)\s*(?:javascript|js))'
VANILLA_CORE = r'(?:vanilla(?:\s+(?:js|javascript))?|(?:plain|native)\s+(?:js|javascript))'

_EN_LEAD = (r'(?:use|using|adopt|choose|pick|select|prefer|switch\s+to|convert(?:\s+it)?\s+to|change(?:\s+it)?\s+to|'
            r'move(?:\s+it)?\s+to|rewrite(?:\s+it)?\s+(?:in|with)|remake(?:\s+it)?\s+(?:in|with)|port(?:\s+it)?\s+to|'
            r'migrate(?:\s+it)?\s+to|go\s+back\s+to|back\s+to|return\s+to|make\s+(?:it|this)|want(?:\s+to\s+use)?)')
_EN_NEG = (r"(?:without(?:\s+using)?|no|not(?:\s+use)?|avoid(?:\s+using)?|remove|drop|don['’]?t(?:\s+use)?|"
           r'do\s+not(?:\s+use)?|stop\s+using|replace)')
_ZH_LEAD = r'(?:使用|用|采用|基于|改为|改成|换成|切换(?:到|成)?|改用|重写为|转成|转为)'
_ZH_NEG = r'(?:不要使用|不要用|不要|不用|不使用|不需要|去掉|移除|去除|别用|避免|弃用|放弃)'

_EN_REACT_POS = re.compile(_EN_LEAD + r'\s+(?:a\s+|an\s+)?' + REACT_CORE + r'\b'
                           r'|(?:build|write|code|implement)(?:\s+\w+){0,4}?\s+(?:in|with)\s+(?:a\s+)?' + REACT_CORE + r'\b'
                           r'|' + REACT_CORE + r'\s+(?:app|application|component|version|project|mode|framework|template|ui|frontend|implementation)\b')
_EN_VANILLA_POS = re.compile(_EN_LEAD + r'\s+(?:a\s+|an\s+)?' + VANILLA_CORE + r'\b'
                             r'|(?:build|write|code|implement)(?:\s+\w+){0,4}?\s+(?:in|with)\s+(?:a\s+)?' + VANILLA_CORE + r'\b')
_ZH_REACT_POS = re.compile(_ZH_LEAD + r'\s*(?:使用\s*)?' + REACT_CORE + r'|' + REACT_CORE + r'\s*(?:实现|版本|应用|组件|项目)')
_ZH_VANILLA_POS = re.compile(_ZH_LEAD + r'\s*(?:使用\s*)?(?:vanilla(?:\s*(?:js|javascript))?(?![a-z])|(?:原生|纯)\s*(?:javascript|js))')
_EN_REACT_NEG = re.compile(_EN_NEG + r'\s+(?:the\s+|using\s+|use\s+)?' + REACT_CORE + r'\b')
_EN_VANILLA_NEG = re.compile(_EN_NEG + r'\s+(?:the\s+|using\s+|use\s+)?(?:vanilla(?:\s+(?:js|javascript))?\b|(?:plain|native)\s+(?:js|javascript)\b)')
_ZH_REACT_NEG = re.compile(_ZH_NEG + r'\s*(?:使用\s*)?' + REACT_CORE)
_ZH_VANILLA_NEG = re.compile(_ZH_NEG + r'\s*(?:使用\s*)?(?:vanilla(?:\s*(?:js|javascript))?(?![a-z])|(?:原生|纯)\s*(?:javascript|js))')
_REACT_VERB = re.compile(r'\breacts?\s+(?:to|when|whenever|on|upon|quickly|fast|faster|properly|badly|poorly|immediately|instantly|strongly)\b|\breacting\s+(?:to|when|on|upon)\b')


def answer_intent(text: str) -> Intent | None:
    """Resolve a short reply to the explicit framework choice question."""
    s = text.strip().lower().strip('.!。！?？ ')
    if re.fullmatch(r'(?:use\s+|choose\s+|pick\s+|用\s*|使用\s*)?(?:react(?:\.?js)?|reactjs)', s):
        return 'switch-react'
    if re.fullmatch(r'(?:use\s+|choose\s+|pick\s+|用\s*|使用\s*)?(?:vanilla(?:\s+(?:js|javascript))?|(?:plain|native|原生|纯)\s*(?:js|javascript))', s):
        return 'switch-vanilla'
    return None


def intent(text: str) -> Intent:
    """Switch only on explicit technology-directed intent; preserve otherwise."""
    text = text.lower()
    text = re.sub(r'(?:from|从)\s*(?:' + REACT_CORE + '|' + VANILLA_CORE + r')\s*(?=(?:to\b|到|改为|改成|换成|切换到))', '', text)
    text = _REACT_VERB.sub(' ', text)
    negatives = [_EN_REACT_NEG, _EN_VANILLA_NEG, _ZH_REACT_NEG, _ZH_VANILLA_NEG]
    react_neg = any(p.search(text) for p in negatives[:1] + negatives[2:3])
    vanilla_neg = any(p.search(text) for p in negatives[1:2] + negatives[3:4])
    positive = text
    for pattern in negatives:
        positive = pattern.sub(' ', positive)
    positive_react = bool(_EN_REACT_POS.search(positive) or _ZH_REACT_POS.search(positive))
    positive_vanilla = bool(_EN_VANILLA_POS.search(positive) or _ZH_VANILLA_POS.search(positive))
    want_react = positive_react or vanilla_neg
    want_vanilla = positive_vanilla or react_neg
    if want_react and want_vanilla:
        return 'clarify'
    if want_react:
        return 'switch-react'
    if want_vanilla:
        return 'switch-vanilla'
    # Explicit technology mentions (for example "React 2048") still select React.
    mentions_react = bool(re.search(r'\b' + REACT_CORE + r'\b', positive))
    mentions_vanilla = bool(re.search(VANILLA_TECH, positive))
    if mentions_react and mentions_vanilla:
        return 'clarify'
    if mentions_react:
        return 'switch-react'
    if mentions_vanilla:
        return 'switch-vanilla'
    return 'preserve'


def active_context(project, revision):
    """Follow parent revisions only. Use message heuristics only for legacy rows without lineage metadata."""
    turns = {t['revision']: t for t in project['messages'] if t.get('state') == 'saved' and t.get('revision')}
    requirements, recent = [], []
    while revision > 0:
        version = project['versions'][revision - 1]
        turn = turns.get(revision, {})
        if 'parent_revision' in version or 'restored_from' in version:
            parent = version.get('parent_revision', revision - 1)
            restored = bool(version.get('restored_from'))
        else:
            match = re.match(r'^Restored revision (\d+)\. Use this source as the base, not superseded changes\.$', turn.get('request', ''))
            parent = int(match.group(1)) if match else revision - 1
            restored = bool(match)
        if not restored and turn:
            requirements.append({k: turn[k] for k in ('original', 'request', 'plan') if k in turn})
            recent.append({k: turn[k] for k in ('request', 'plan', 'state', 'revision') if k in turn})
        if parent < 0 or parent >= revision:
            break
        revision = parent
    return requirements[::-1], recent[::-1]
