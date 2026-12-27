"""檢查有沒有新的兌換碼：只抓、只列出，不修改任何檔案。

來源
  1. 巴哈姆特「心動小鎮」集中串第一篇的「目前可用」與「已失效」：決定有哪些碼
  2. heartopia.life 的兌換碼表格：只用來對照獎勵與到期時間，讀不到也不影響結果

用法
  python .github/scripts/check_redeem_codes.py
  python .github/scripts/check_redeem_codes.py --forum 存好的網頁.html --rewards 存好的網頁.html   （離線測試）

結束碼：0 = 正常（不論有沒有新碼）；1 = 巴哈讀不到，或內容和預期不同
只用 Python 內建模組。網站拒絕讀取時直接停止，不假裝成瀏覽器、也不重複嘗試。
"""
import argparse
import html
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path

FORUM = 'https://forum.gamer.com.tw/C.php?bsn=75403&snA=95'
REWARDS = 'https://heartopia.life/codes/'
DATA = Path(__file__).resolve().parents[2] / 'data' / 'redeem-codes.json'
TAIPEI = timezone(timedelta(hours=8))
CODE = re.compile(r'[A-Za-z0-9]{5,30}')
VOID = {'br', 'img', 'hr', 'input', 'meta', 'link', 'source', 'wbr', 'area', 'col', 'embed', 'track', 'base'}


class Problem(Exception):
    """來源讀不到或格式不同，訊息直接給人看。"""


def fetch(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'redeem-code-checker/0.1'})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return response.read(5_000_000).decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        blocked = '，網站拒絕讀取' if e.code in (401, 403, 429, 503) else ''
        raise Problem(f'HTTP {e.code}{blocked}') from None
    except OSError as e:
        raise Problem(f'連線失敗：{getattr(e, "reason", e)}') from None


class FirstPost(HTMLParser):
    """取出第一個 class 含 c-article__content 的區塊文字，區塊與 <br> 都當成換行。"""

    def __init__(self):
        super().__init__()
        self.depth, self.done, self.parts = 0, False, []

    def handle_starttag(self, tag, attrs):
        if self.done:
            return
        if self.depth:
            self.parts.append('\n' if tag in ('br', 'div', 'p', 'li') else '')
            self.depth += tag not in VOID
        elif 'c-article__content' in (dict(attrs).get('class') or '').split():
            self.depth = 1

    def handle_endtag(self, tag):
        if self.depth and tag not in VOID:
            self.depth -= 1
            self.parts.append('\n' if tag in ('div', 'p', 'li') else '')
            self.done = not self.depth

    def handle_data(self, data):
        if self.depth:
            self.parts.append(data)


def read_forum(page):
    """回傳（可用的碼, 已失效的碼, 看不懂的行）。"""
    parser = FirstPost()
    parser.feed(page)
    text = ''.join(parser.parts)
    found = re.search(r'目前可用\s*[:：]?(.*?)\n\s*已失效\s*[:：]?(.*)', text, re.S)
    if not found:
        raise Problem('找不到「目前可用」和「已失效」兩段，版面可能改了')
    lines = [[s.strip() for s in part.split('\n') if s.strip()] for part in found.groups()]
    active = list(dict.fromkeys(s for s in lines[0] if CODE.fullmatch(s)))
    if not active:
        raise Problem('「目前可用」裡沒有讀到任何兌換碼，版面可能改了')
    return active, {s.casefold() for s in lines[1] if CODE.fullmatch(s)}, [s for s in lines[0] if not CODE.fullmatch(s)]


def read_rewards(page):
    """回傳 {小寫代碼: (代碼, 獎勵原文, 到期時間)}，只看標題列有 Code、Rewards、Expires 的表格。

    到期時間換成台灣時間的 ISO 格式；寫法不同（例如同時列兩個日期）就保留原文，交給人判斷。
    """
    result = {}
    for table in re.findall(r'<table.*?</table>', page, re.S):
        rows = [
            [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', cell))).strip() for cell in re.findall(r'<t[hd]\b.*?>(.*?)</t[hd]>', row, re.S)]
            for row in re.findall(r'<tr.*?</tr>', table, re.S)
        ]
        if not rows or rows[0][:3] != ['Code', 'Rewards', 'Expires']:
            continue
        for row in rows[1:]:
            code = row[0].split(' ')[0] if len(row) >= 3 else ''  # 新碼後面會接 NEW 標籤
            if not CODE.fullmatch(code):
                continue
            until = row[2]
            if re.fullmatch(r'\d{4}-\d\d-\d\d \d\d:\d\d UTC', until):
                try:
                    until = datetime.strptime(until, '%Y-%m-%d %H:%M UTC').replace(tzinfo=timezone.utc).astimezone(TAIPEI).isoformat()
                except ValueError:
                    pass
            result[code.casefold()] = (code, row[1], until)
    if not result:
        raise Problem('找不到兌換碼表格，版面可能改了')
    return result


def read_site():
    codes = json.loads(DATA.read_text(encoding='utf-8'))['codes']
    now = datetime.now(TAIPEI)
    alive = [c for c in codes if not c.get('expiresAt') or datetime.fromisoformat(c['expiresAt']) > now]
    return {c['code'].casefold() for c in codes}, [c['code'] for c in alive]


def safe(text):
    """外部文字放進報告前，去掉會被當成 Markdown 或 HTML 的符號。"""
    return re.sub(r'\s+', ' ', re.sub(r'[|<>`\[\]*_~@#\\]', ' ', text)).strip()[:200]


def scan(forum_page, rewards_page):
    """回傳（報告文字的每一行, 新碼清單 [(代碼, 獎勵原文, 到期日)]）；查不到的欄位是空字串。"""
    active, dead, unknown = read_forum(forum_page())
    known, alive = read_site()
    listed = {c.casefold() for c in active}
    # 網站上還有效的碼一組都對不到，多半是抓錯段落，不當成「全部都是新碼」
    if alive and not any(c.casefold() in listed for c in alive):
        raise Problem('抓到的碼和網站現有的完全對不上，可能抓錯內容')

    note = ''
    try:
        rewards = read_rewards(rewards_page())
    except Problem as e:
        rewards, note = {}, f'獎勵來源讀不到（{safe(str(e))}），這次沒有獎勵和到期日可以對照。'

    both = sorted(listed & dead)
    new = [(c, *rewards.get(c.casefold(), ('', '', ''))[1:]) for c in active if c.casefold() not in known | dead]
    out = [f'巴哈「目前可用」{len(active)} 組，網站還有效的 {len(alive)} 組。', '']
    if new:
        out += [f'### 新的兌換碼：{len(new)} 組', '', '| 代碼 | 獎勵（來源原文） | 到期（台灣時間） |', '|---|---|---|']
        out += [f'| `{c}` | {safe(reward) or "查不到"} | {safe(until[:16].replace("T", " ")) or "查不到"} |' for c, reward, until in new]
    else:
        out.append('### 沒有新的兌換碼')

    checks = []
    if note:
        checks.append(note)
    gone = [c for c in alive if c.casefold() in dead]
    if gone:
        checks.append('網站還顯示有效，但巴哈列在已失效：' + '、'.join(f'`{c}`' for c in gone))
    missing = [c for c in alive if c.casefold() not in listed | dead]
    if missing:
        checks.append('網站有，但巴哈沒有列：' + '、'.join(f'`{c}`' for c in missing))
    extra = [v[0] for k, v in rewards.items() if k not in listed | dead | known]
    if extra:
        checks.append('只有 heartopia.life 有列：' + '、'.join(f'`{c}`' for c in extra))
    if both:
        checks.append('巴哈同時列在可用和已失效，先不當新碼：' + '、'.join(f'`{c}`' for c in both))
    if unknown:
        checks.append('「目前可用」裡看不懂的文字：' + '、'.join(safe(s) for s in unknown[:10]))
    if checks:
        out += ['', '### 需要人看一下', ''] + ['- ' + s for s in checks]
    out += ['', f'來源：[巴哈集中串]({FORUM})、[heartopia.life]({REWARDS})。']
    return out, new


def publish(lines):
    """印出報告；在 GitHub 上執行時，同時顯示在該次執行的摘要頁。"""
    text = '\n'.join(lines) + '\n'
    print(text)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8') as f:
            f.write(text + '\n')


def run(description):
    """讀參數、抓來源、印報告。回傳（結束碼, 新碼清單）。"""
    sys.stdout.reconfigure(encoding='utf-8')
    args = argparse.ArgumentParser(description=description)
    args.add_argument('--forum', help='改讀存好的巴哈網頁')
    args.add_argument('--rewards', help='改讀存好的 heartopia.life 網頁')
    args = args.parse_args()

    def source(path, url):
        return lambda: Path(path).read_text(encoding='utf-8', errors='replace') if path else fetch(url)

    try:
        lines, new = scan(source(args.forum, FORUM), source(args.rewards, REWARDS))
    except Problem as e:
        publish(['## 兌換碼檢查', '', '### 檢查失敗', '', f'巴哈集中串：{safe(str(e))}。網站資料沒有變動。'])
        return 1, []
    publish(['## 兌換碼檢查', ''] + lines)
    return 0, new


if __name__ == '__main__':
    sys.exit(run('檢查有沒有新的兌換碼（只列出，不修改檔案）')[0])
