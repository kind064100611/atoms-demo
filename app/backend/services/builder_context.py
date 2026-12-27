"""Resolve framework requests and reconstruct active revision ancestry."""
import re
from typing import Literal

Intent = Literal['preserve','switch-react','switch-vanilla','clarify']
REACT = r'(?<![a-z])react(?:\.?js)?(?![a-z])'
VANILLA = r'(?:\bvanilla\b(?:\s+(?:js|javascript))?|(?:plain|native|原生|纯)\s*(?:javascript|js))'
NEGATIVE = r"(?:\b(?:without|avoid|remove|not|no|don['’]?t(?: use)?|do not(?: use)?)\b|不要使用|不要用|不要|不用|不使用|移除|去掉|别用)\s*(?:the\s+)?"


def intent(text: str) -> Intent:
    text = text.lower()
    text = re.sub(r'(?:from|从)\s*(?:'+REACT+'|'+VANILLA+r')\s*(?=(?:to\b|改为|换成|切换到))','',text)
    text = re.sub(r'\b(?:buttons?|controls?|items?|cards?|elements?|it|should|must|can|will)\s+react\b','',text)
    text = re.sub(r'\breact\s+(?:when|faster|more|by|to\s+(?:clicks?|taps?|input|changes?|events?|mouse|key))\b','',text)
    negative = NEGATIVE
    no_react = bool(re.search(negative+REACT,text))
    no_vanilla = bool(re.search(negative+VANILLA,text))
    positive = re.sub(negative+'(?:'+REACT+'|'+VANILLA+')','',text)
    react = bool(re.search(REACT,positive)) or no_vanilla
    vanilla = bool(re.search(VANILLA,positive)) or no_react
    if react and vanilla:
        return 'clarify'
    if react:
        return 'switch-react'
    if vanilla:
        return 'switch-vanilla'
    return 'preserve'


def active_context(project, revision):
    """Follow parent revisions only. Older builds recorded restore targets in their messages."""
    turns = {t['revision']: t for t in project['messages'] if t.get('state')=='saved' and t.get('revision')}
    requirements, recent = [], []
    while revision > 0:
        version = project['versions'][revision-1]
        turn = turns.get(revision, {})
        restored = re.match(r'^Restored revision (\d+)\. Use this source as the base, not superseded changes\.$',turn.get('request',''))
        parent = version.get('parent_revision',int(restored[1]) if restored else revision-1)
        if not (version.get('restored_from') or restored) and turn:
            requirements.append({k:turn[k] for k in ('original','request','plan') if k in turn})
            recent.append({k:turn[k] for k in ('request','plan','state','revision') if k in turn})
        if parent<0 or parent>=revision:
            break
        revision = parent
    return requirements[::-1], recent[::-1]
