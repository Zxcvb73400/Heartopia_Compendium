"""有新的兌換碼時直接推 main 上站；資料不全的才開草稿 Pull Request 等人補。

流程
  1. 用 check_redeem_codes.py 找新碼；來源讀不到或格式變了就停止，不動任何檔案
  2. 上一個 Pull Request 還沒處理完時先不開新的，免得互相衝突
  3. 開過 Pull Request 但被關閉的碼不再提，所以「不要這組」只要關掉它就好
  4. 獎勵或到期日查不到、或道具沒有中文對照時不猜，改開草稿，補好才能合併

需要 git 與 gh（GitHub 的執行環境內建），以及 GH_TOKEN。
設定：Settings → Actions → General → Workflow permissions →
      勾選「Allow GitHub Actions to create and approve pull requests」
"""
import json
import re
import subprocess
import sys
from datetime import datetime, timezone

sys.dont_write_bytecode = True
from check_redeem_codes import DATA, FORUM, REWARDS, TAIPEI, publish, run, safe  # noqa: E402

BASE = 'main'
PREFIX = 'bot/redeem-codes-'
MARK = re.compile(r'<!-- redeem-codes: ([A-Za-z0-9 ]+) -->')
ROOT = DATA.parents[1]
# 英文道具名稱（單數、小寫）→ 網站用的名稱。沒有列在這裡的不會自己翻譯
ITEMS = {
    'moonlight crystal': '月光水晶',
    'gold': '金幣',
    'wishing star': '滿願星',
    'repair kit': '維修盒',
    'crafty repair kit': '維修盒',
    'rainbow bouquet': '彩虹花束',
    'surprise gacha': '驚喜扭蛋',
    'growth booster': '生長素',
    'mermaid perfume': '人魚香水',
    'mermaid fish attractor': '人魚誘魚劑',
    'premium fertilizer': '優質肥料',
}


def command(*args):
    done = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if done.returncode:
        raise RuntimeError(f'{args[0]} {args[1]} 失敗：{done.stderr.strip()[-300:]}')
    return done.stdout


def translate(text):
    """「50 Moonlight Crystals, 50,000 Gold」→ ['月光水晶×50', '金幣×50000']；有任何一項看不懂就回傳空清單。"""
    result = []
    for part in re.split(r',\s+', text.strip()):
        found = re.fullmatch(r"(\d[\d,]*) ([A-Za-z' -]+)", part)
        key = found[2].casefold() if found else ''
        name = ITEMS.get(key) or ITEMS.get(key.removesuffix('s'))
        if not name:
            return []
        result.append(name + '×' + found[1].replace(',', ''))
    return result


def entry(code, reward, until):
    """轉成 redeem-codes.json 的一筆；until 是台灣時間的 ISO 格式，其他寫法當成查不到。"""
    item = {'addedAt': datetime.now(TAIPEI).strftime('%Y-%m-%d'), 'code': code}
    if re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+08:00', until):
        end = datetime.fromisoformat(until)
        item['expiresAt'] = end.isoformat()
    item['reward'] = translate(reward)
    if 'expiresAt' in item:
        item['expires'] = end.astimezone(timezone.utc).strftime('%Y-%m-%d')
    return item


def pull_requests():
    """這個機器人開過的 Pull Request（不含別人從 fork 開的）。"""
    fields = 'number,state,headRefName,body,url,isCrossRepository'
    found = json.loads(command('gh', 'pr', 'list', '--state', 'all', '--limit', '300', '--json', fields))
    return [p for p in found if not p['isCrossRepository'] and p['headRefName'].startswith(PREFIX)]


def body(items, new):
    lines = ['機器人找到新的兌換碼，**按 Merge 之後才會出現在網站上**。', '']
    if any(incomplete(i) for i in items):
        lines += ['⚠️ **有資料查不到，所以先開成草稿。** 請到「Files changed」編輯 `data/redeem-codes.json`，補好標「請補」的欄位，再按「Ready for review」和 Merge。寫法：', '',
                  '```json', '"expiresAt": "2027-01-31T23:59:00+08:00",', '"reward": ["月光水晶×20", "金幣×50000"]', '```', '',
                  '沒有寫 `expiresAt` 的話，網站會顯示「長期有效」。', '']
    lines += ['| 代碼 | 獎勵 | 到期（台灣時間） | 來源原文 |', '|---|---|---|---|']
    for item, (_, reward, until) in zip(items, new):
        end = item['expiresAt'][:16].replace('T', ' ') if 'expiresAt' in item else '請補'
        lines.append(f"| `{item['code']}` | {'、'.join(item['reward']) or '請補'} | {end} | {safe(reward + ' ' + until) or '查不到'} |")
    lines += [
        '',
        '合併前請確認：',
        '- 遊戲內可以兌換，而且是台服的碼',
        '- 獎勵數量正確',
        '- 到期時間正確',
        '',
        '不要這組的話，直接關閉這個 Pull Request，之後不會再提。',
        '',
        f'來源：[巴哈集中串]({FORUM})、[heartopia.life]({REWARDS})',
        '',
        '<!-- redeem-codes: ' + ' '.join(i['code'] for i in items) + ' -->',
    ]
    return '\n'.join(lines)


def incomplete(item):
    return not item['reward'] or 'expiresAt' not in item


def open_pr(new):
    """回傳要顯示的結果文字。"""
    earlier = pull_requests()
    waiting = [p for p in earlier if p['state'] == 'OPEN']
    if waiting:
        return f"上一個 Pull Request 還沒處理，這次先不開新的：{waiting[0]['url']}"
    seen = {c.casefold() for p in earlier for m in MARK.findall(p['body'] or '') for c in m.split()}
    new = [n for n in new if n[0].casefold() not in seen]
    if not new:
        return '這些碼之前都開過 Pull Request，不再重複提出。'

    data = json.loads(DATA.read_text(encoding='utf-8'))
    items = [entry(*n) for n in new]
    data['codes'] = items[::-1] + data['codes']  # 巴哈由舊到新，網站由新到舊
    data['checkedAt'] = datetime.now(TAIPEI).isoformat(timespec='seconds')
    names = '、'.join(i['code'] for i in items)
    title = f'新增:兌換碼 {names}'
    if not any(incomplete(i) for i in items):
        DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
        command('git', 'add', '--', 'data/redeem-codes.json')
        command('git', '-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-m', title)
        command('git', 'push', 'origin', 'HEAD:refs/heads/main')
        return f'已直接推 main 上站：{names}'

    branch = PREFIX + datetime.now(TAIPEI).strftime('%Y%m%d-%H%M%S')

    command('git', 'switch', '-c', branch)
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
    command('git', 'add', '--', 'data/redeem-codes.json')
    command('git', '-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-m', title)
    command('git', 'push', 'origin', f'HEAD:refs/heads/{branch}')
    draft = ['--draft'] if any(incomplete(i) for i in items) else []
    try:
        url = command('gh', 'pr', 'create', '--base', BASE, '--head', branch, '--title', title, '--body', body(items, new), *draft).strip()
    except RuntimeError:
        command('git', 'push', 'origin', '--delete', branch)  # 沒開成就把剛推的分支收回，下次可以重來
        raise
    return f"已開 Pull Request{'（草稿，有資料要補）' if draft else ''}：{url}"


def main():
    code, new = run('有新的兌換碼時直接推 main，資料不全才開草稿 Pull Request')
    if code or not new:
        return code
    try:
        publish(['### Pull Request', '', open_pr(new)])
    except RuntimeError as e:
        publish([
            '### Pull Request 沒有開成', '', safe(str(e)), '',
            '如果上面寫不允許 GitHub Actions 建立 Pull Request，請到 Settings → Actions → General → Workflow permissions，勾選「Allow GitHub Actions to create and approve pull requests」後再執行一次。',
        ])
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
