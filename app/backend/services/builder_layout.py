"""Conservative equality for authoring files, without executing source."""
from html.parser import HTMLParser
import tinycss2


class Markup(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.literal = 0

    def handle_starttag(self, tag, attrs):
        self.parts.append(('open', tag, tuple(attrs)))
        if tag in ('pre', 'textarea', 'code'):
            self.literal += 1

    def handle_endtag(self, tag):
        self.parts.append(('close', tag))
        if tag in ('pre', 'textarea', 'code'):
            self.literal -= 1

    def handle_data(self, text):
        if self.literal or text.strip() or '\n' not in text:
            self.parts.append(('text', text))

    def handle_decl(self, decl):
        self.parts.append(('decl',decl))


def tokens(items, selector=False):
    result = []
    gap = False
    for token in items:
        if token.type == 'comment':
            continue
        if token.type == 'whitespace':
            gap = True
            continue
        # A descendant combinator is significant even between two compound selectors.
        raw = token.serialize()
        if selector and gap and result and result[-1][1] not in (',','>','+','~') and raw not in (',','>','+','~'):
            result.append(('space',' '))
        gap = False
        if token.type == 'function':
            raw = (token.name,tokens(token.arguments,selector))
        elif token.type == 'string':
            raw = token.value
        result.append((token.type,raw))
    return result


def rules(items):
    result = []
    for rule in items:
        if rule.type == 'qualified-rule':
            declarations = tinycss2.parse_declaration_list(rule.content,skip_comments=True,skip_whitespace=True)
            body = [(d.name,d.important,tokens(d.value)) if d.type=='declaration' else d.serialize() for d in declarations]
            result.append((tokens(rule.prelude,True), body))
        elif rule.type == 'at-rule':
            nested = tinycss2.parse_rule_list(rule.content,skip_comments=True,skip_whitespace=True) if rule.content is not None else []
            result.append((rule.at_keyword,tokens(rule.prelude),rules(nested)))
    return result


def layout(files):
    page = Markup()
    page.feed(files['index.html'])
    page.close()
    css = tinycss2.parse_stylesheet(files['styles.css'],skip_comments=True,skip_whitespace=True)
    return page.parts, rules(css)
