"""Conservative equality for authoring files, without executing source."""
from html.parser import HTMLParser
import re
import tinycss2

VOID = {'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
LITERAL = {'pre','textarea','code'}
INLINE = {'a','abbr','audio','b','bdi','bdo','br','button','canvas','cite','code','data','del','dfn','em','img',
          'input','ins','kbd','label','mark','meter','object','output','picture','progress','q','ruby','s','samp',
          'select','small','span','strong','sub','sup','svg','textarea','time','u','var','video','wbr'}


class Markup(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = {'tag': '#document', 'attrs': (), 'children': []}
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = {'tag': tag, 'attrs': tuple(attrs), 'children': []}
        self.stack[-1]['children'].append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1]['children'].append({'tag': tag, 'attrs': tuple(attrs), 'children': []})

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i]['tag'] == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        self.stack[-1]['children'].append({'text': data})

    def handle_decl(self, decl):
        self.stack[-1]['children'].append({'decl': decl})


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


def render_children(children, literal=False, block=False):
    """Collapse formatting whitespace only where it cannot affect rendered text.

    At block boundaries indentation collapses away; between inline content a
    whitespace-only text node becomes a single significant space. Anything
    uncertain is kept verbatim so it is reported as a change.
    """
    items = []
    for child in children:
        if 'text' in child:
            if literal:
                items.append(('text', child['text']))
            else:
                text = re.sub(r'\s+', ' ', child['text'])
                if text:
                    items.append(('text', text))
        elif 'tag' in child:
            tag = child['tag']
            inner = render_children(child['children'], literal or tag in LITERAL, tag not in INLINE)
            items.append(('node', ('el', tag, child['attrs'], inner), tag in INLINE))
        elif 'decl' in child:
            items.append(('decl', child['decl']))

    if literal or not block:
        return tuple(item[1] if item[0] in ('text', 'node') else ('space', ' ') for item in items)

    def inline_at(index, step):
        j = index + step
        while 0 <= j < len(items):
            item = items[j]
            if item[0] == 'text':
                return True
            if item[0] == 'node':
                return item[2]
            j += step
        return False

    out = []
    for i, item in enumerate(items):
        if item[0] != 'text':
            out.append(item[1])
            continue
        text = item[1]
        if text == ' ':
            if inline_at(i, -1) and inline_at(i, 1):
                out.append(('space', ' '))
            continue
        if text.startswith(' ') and not inline_at(i, -1):
            text = text[1:]
        if text.endswith(' ') and not inline_at(i, 1):
            text = text[:-1]
        if text:
            out.append(('text', text))
    return tuple(out)


def layout(files):
    page = Markup()
    page.feed(files['index.html'])
    page.close()
    css = tinycss2.parse_stylesheet(files['styles.css'], skip_comments=True, skip_whitespace=True)
    return render_children(page.root['children']), rules(css)
