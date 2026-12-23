"""Build compact JSON data for 주식 타임머신 (Top50 stock game).
Usage: python3 build_data.py [--snapshot PATH] [--start 2016-01-01]
Top 50 list source (first that works):
  1) --snapshot PATH (brief snapshot.json, optional)
  2) companiesmarketcap.com live page
  3) committed data/top50.json ticker list
Downloads Adj Close (dividends/splits reflected) + FX via yfinance, converts to USD,
writes data/top50.json + data/meta.json. Stocks that left the Top 50 are kept (rank=None)
so saved games on devices keep working.
"""
import argparse, json, sys, re, math, urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import pandas as pd, yfinance as yf

KST = ZoneInfo("Asia/Seoul")
ROOT = Path(__file__).parent
DATA = ROOT / "data"
ap = argparse.ArgumentParser()
ap.add_argument("--snapshot")
ap.add_argument("--start", default="2016-01-01")
a = ap.parse_args()

old = json.load(open(DATA / "top50.json")) if (DATA / "top50.json").exists() else None

def from_snapshot(p):
    return [dict(r) for r in json.load(open(p))["by_market_cap"]], "snapshot"

def from_cmc():
    from bs4 import BeautifulSoup
    req = urllib.request.Request("https://companiesmarketcap.com/", headers={"User-Agent": "Mozilla/5.0"})
    html = urllib.request.urlopen(req, timeout=30).read().decode("utf-8")
    soup = BeautifulSoup(html, "html.parser")
    out = []
    for r in soup.select("#cmkt tbody tr"):
        ne = r.select_one(".company-name"); cd = r.select_one(".company-code")
        tds = r.find_all("td")
        if not ne or not cd or len(tds) < 8: continue
        for sp in cd.select(".rank"): sp.extract()
        out.append({"rank": int(tds[1].get("data-sort") or tds[1].get_text(strip=True)),
                    "name": ne.get_text(strip=True), "ticker": cd.get_text(strip=True),
                    "mc": float(tds[3].get("data-sort")), "country": tds[7].get_text(strip=True)})
        if len(out) >= 50: break
    if len(out) < 45: raise RuntimeError(f"CMC rows={len(out)}")
    return out, "companiesmarketcap"

def from_committed():
    if not old: raise SystemExit("no ticker list available")
    rows = [{"rank": o["rank"], "name": o["n"], "ticker": o["t"], "mc": o.get("mc"), "country": o.get("country", "")}
            for o in old["s"] if o["rank"]]
    return rows, "committed list"

snap, source = None, None
for fn in ([lambda: from_snapshot(a.snapshot)] if a.snapshot else []) + [from_cmc, from_committed]:
    try:
        snap, source = fn(); break
    except Exception as e:
        print("source failed:", e, file=sys.stderr)
print("Top50 source:", source, len(snap))
BASEKO = {"Apple":"애플","Alphabet (Google)":"알파벳(구글)","NVIDIA":"엔비디아","Microsoft":"마이크로소프트","Amazon":"아마존","TSMC":"TSMC","SpaceX":"스페이스X","Saudi Aramco":"사우디 아람코","Anthropic":"앤트로픽","Tesla":"테슬라","Meta Platforms (Facebook)":"메타","Broadcom":"브로드컴","Eli Lilly":"일라이 릴리","Berkshire Hathaway":"버크셔 해서웨이","Walmart":"월마트","Samsung":"삼성전자","JPMorgan Chase":"JP모건","Micron Technology":"마이크론","Visa":"비자","AMD":"AMD","SK Hynix":"SK하이닉스","Exxon Mobil":"엑슨모빌","Johnson & Johnson":"존슨앤드존슨","Mastercard":"마스터카드","AbbVie":"애브비","ASML":"ASML","China Construction Bank":"중국건설은행","Costco":"코스트코","Cisco":"시스코","Palantir":"팔란티어","CXMT":"CXMT","Chevron":"셰브론","Coca-Cola":"코카콜라","Agricultural Bank of China":"중국농업은행","Procter & Gamble":"P&G","Roche":"로슈","Tencent":"텐센트","Palo Alto Networks":"팔로알토","Merck":"머크","Home Depot":"홈디포","ICBC":"중국공상은행","Bank of China":"중국은행","General Electric":"GE","UnitedHealth":"유나이티드헬스","Bank of America":"뱅크오브아메리카","Intel":"인텔","Oracle":"오라클","Philip Morris International":"필립모리스","Novartis":"노바티스","AstraZeneca":"아스트라제네카","Oracle":"오라클","Dell":"델","HSBC":"HSBC","Caterpillar":"캐터필러","Lam Research":"램리서치","Applied Materials":"어플라이드","Netflix":"넷플릭스"}
KO = dict(BASEKO)
if old: KO.update({o["n"]: o["ko"] for o in old["s"]})
SUF = {".SR":"SAR",".KS":"KRW",".SS":"CNY",".SW":"CHF",".HK":"HKD",".T":"JPY",".L":"GBP",".PA":"EUR",".DE":"EUR"}
# 예전에 Top 50이었던 종목도 계속 포함 (사용자 게임 기록이 깨지지 않도록), rank=None
prev = []
if old:
    cur_t = {r["ticker"] for r in snap}
    for o in old["s"]:
        if o["t"] not in cur_t:
            prev.append({"ticker": o["t"], "name": o["n"], "rank": None, "country": o.get("country", "")})
snap = snap + prev
tk = [r["ticker"] for r in snap]
ccy = {t: next((c for s,c in SUF.items() if t.endswith(s)), "USD") for t in tk}
fxt = {c: f"USD{c}=X" for c in set(ccy.values()) | {"KRW"} if c != "USD"}
end = (datetime.now(KST).date() + timedelta(days=1)).isoformat()
raw = yf.download(tk + list(fxt.values()), start=a.start, end=end, auto_adjust=False, progress=False, threads=True)
adj = raw["Adj Close"]
fx = adj[list(fxt.values())].ffill()

# ── 장 마감 확정가 보강 ─────────────────────────────────────────────
# Yahoo가 일봉 Adj Close의 최신 날짜 칸을 몇 시간 동안 비워 두는 경우가 있어,
# 그런 종목만 v8 chart meta의 regularMarketPrice(정규장 가격)로 빈칸을 채운다.
# 안전장치: 정규장 개장 중이면 채택 안 함 / 마감 확정가로 볼 수 있을 때만 채택 /
#           거래일이 기존 마지막 유효일보다 뒤이고 미래가 아닐 때만 / 통화 일치 / 이상치 제외.
# adj는 현지 통화 기준(아래 루프에서 USD 환산)이므로 환산 전 단계에서 채운다.
_chart_cache = {}   # 종목별 v8 chart 응답 캐시 (보강·장중 제외가 같은 응답을 공유, 중복 조회 방지)
def _chart_json(t):
    if t not in _chart_cache:
        try:
            url = f"https://query1.finance.yahoo.com/v8/finance/chart/{t}?range=5d&interval=1d"
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            _chart_cache[t] = json.load(urllib.request.urlopen(req, timeout=8))["chart"]["result"][0]
        except Exception as e:
            _chart_cache[t] = e
    v = _chart_cache[t]
    if isinstance(v, Exception): raise v
    return v

def fill_missing_close(t, adj):
    try:
        raw_s = adj[t].dropna()
        if raw_s.empty: return
        last_valid = raw_s.index[-1]
        latest = adj.index[adj[tk].notna().any(axis=1)][-1]
        if not (last_valid < latest): return          # 이미 최신 날짜까지 있음 → 조회 안 함
        j = _chart_json(t); m = j["meta"]
        now = datetime.now(timezone.utc).timestamp()
        reg = (m.get("currentTradingPeriod") or {}).get("regular") or {}
        rs, re_ = reg.get("start"), reg.get("end")
        rmt, px = m.get("regularMarketTime"), m.get("regularMarketPrice")
        if rs is None or re_ is None or rmt is None or px is None: return
        tz = ZoneInfo(m["exchangeTimezoneName"])
        rmt_local = datetime.fromtimestamp(rmt, tz)
        # 1) 장중 가격 차단
        if rs <= now < re_:
            print(f"fill skip {t}: 정규장 개장 중"); return
        # 2) 마감 확정가인지 확인
        if now >= re_:
            # 현재 거래일 세션이 끝난 뒤: 그 세션 마감 무렵 이후의 가격이어야 함
            if not (rmt >= re_ - 300):
                print(f"fill skip {t}: 마감 확정가 아님 (rmt={rmt_local})"); return
        else:
            # 현재 거래일 개장 전(다음 세션으로 넘어간 상태): 가격 시각이 이전 세션의 것이어야 하고,
            # 그 거래일의 정규장 마감 이후 가격이어야 함 (일봉 타임스탬프 = 그날 정규장 시작)
            if not (rmt < rs):
                print(f"fill skip {t}: 이전 세션 가격 아님"); return
            opens = {}
            for ts in j.get("timestamp") or []:
                d0 = datetime.fromtimestamp(ts, tz)
                opens[d0.date()] = d0
            op = opens.get(rmt_local.date())
            if op is None:
                print(f"fill skip {t}: 거래일 세션 시작 확인 불가"); return
            sess_len = re_ - rs
            if sess_len <= 0 or not (rmt >= op.timestamp() + sess_len - 300):
                print(f"fill skip {t}: 그날 정규장 마감 전 가격 (rmt={rmt_local})"); return
        # 3) 날짜 검증 (역행·미래 방지)
        trade_date = rmt_local.date()
        if not (trade_date > last_valid.date()):
            return
        if trade_date > datetime.now(tz).date() or rmt > now + 300:
            print(f"fill skip {t}: 미래 날짜 {trade_date}"); return
        if trade_date.weekday() >= 5: return
        # 4) 통화·값 검증
        if m.get("currency") and m.get("currency") != ccy[t]:
            print(f"fill skip {t}: 통화 불일치 {m.get('currency')} != {ccy[t]}"); return
        px = float(px)
        if not math.isfinite(px) or px <= 0: return
        prev = float(raw_s.iloc[-1])
        if prev > 0 and not (0.5 <= px / prev <= 2.0):
            print(f"fill skip {t}: 이상치 {prev} → {px}"); return
        key = pd.Timestamp(trade_date).as_unit(adj.index.unit) if hasattr(adj.index, "unit") else pd.Timestamp(trade_date)
        if key in adj.index and pd.notna(adj.at[key, t]): return
        adj.loc[key, t] = px
        filled.append((t, trade_date.isoformat(), px))
        print(f"fill {t}: {trade_date} {px} ({ccy[t]}, 마감 확정가 보강)")
    except Exception as e:
        print(f"fill error {t}: {e}", file=sys.stderr)

# ── 개장 중인 거래소의 당일 장중 일봉 제외 ─────────────────────────
# yfinance 일봉은 정규장이 열려 있는 동안 그날의 장중 가격을 일봉처럼 돌려준다.
# 현재 시각이 해당 거래소 정규장 시간(regular.start <= now < regular.end)이면
# 그 거래소 현지 날짜의 당일 일봉을 비워(NaN) 직전 마감일 종가만 남긴다.
# 이미 마감된 거래소(now >= regular.end)나 개장 전(now < regular.start)의 값은 그대로 둔다.
# 세션 정보를 못 받으면(네트워크 오류 등) 그 종목은 건드리지 않고 계속 진행한다.
def drop_intraday_today(t, adj):
    try:
        if adj[t].dropna().empty: return
        m = _chart_json(t)["meta"]
        reg = (m.get("currentTradingPeriod") or {}).get("regular") or {}
        rs, re_ = reg.get("start"), reg.get("end")
        if rs is None or re_ is None or not m.get("exchangeTimezoneName"): return
        now = datetime.now(timezone.utc).timestamp()
        if not (rs <= now < re_): return          # 개장 중이 아니면 유지
        tz = ZoneInfo(m["exchangeTimezoneName"])
        today = datetime.now(tz).date()
        sess_day = datetime.fromtimestamp(rs, tz).date()
        if sess_day != today: return               # 세션 정보가 오늘 것이 아니면 판단 보류
        for key in adj.index[adj.index.normalize() >= pd.Timestamp(today)]:
            if pd.notna(adj.at[key, t]):
                print(f"intraday drop {t}: {key.date()} {adj.at[key, t]} (정규장 개장 중 → 장중 일봉 제외)")
                dropped.append((t, key.date().isoformat()))
                adj.at[key, t] = float("nan")
    except Exception as e:
        print(f"intraday check error {t}: {e}", file=sys.stderr)

dropped = []
adj = adj.copy()
for t in tk:
    if t in adj.columns: drop_intraday_today(t, adj)
if dropped: print("장중 일봉 제외:", len(dropped), "종목")
# ────────────────────────────────────────────────────────────────

filled = []
for t in tk:
    if t in adj.columns: fill_missing_close(t, adj)
adj = adj.sort_index()
if filled: print("마감 확정가 보강:", len(filled), "종목")
# ────────────────────────────────────────────────────────────────
dates = adj.index[adj[tk].notna().any(axis=1)]
dates = dates[dates.dayofweek < 5] if False else dates
fx = fx.reindex(dates).ffill().bfill()
out, missing = [], []
for r in snap:
    t = r["ticker"]; s = adj[t].reindex(dates) if t in adj else None
    if s is None or s.notna().sum() == 0:
        missing.append(t); continue
    if ccy[t] != "USD": s = s / fx[fxt[ccy[t]]]
    s = s.ffill()  # carry last close across other markets' holidays
    first = s.first_valid_index(); i0 = list(dates).index(first)
    vals = [float(f"{v:.5g}") for v in s.iloc[i0:].tolist()]
    raw_s = adj[t].dropna()
    d1 = float(f"{(raw_s.iloc[-1]/raw_s.iloc[-2]-1)*100:.4g}") if len(raw_s) > 1 else None
    out.append({"d1": d1, "lc": float(f"{raw_s.iloc[-1]:.6g}"), "ld": raw_s.index[-1].strftime("%Y-%m-%d"), "t": t, "n": r["name"], "ko": KO.get(r["name"], r["name"]), "rank": r["rank"],
                "ccy": ccy[t], "country": r.get("country",""), "mc": r.get("mc"), "i0": i0, "p": vals})
krw = [round(float(v), 2) for v in fx[fxt["KRW"]].tolist()]
data = {"d": [d.strftime("%Y-%m-%d") for d in dates], "usdkrw": krw, "s": out}
if len(missing) > 5 or len(out) < 40:
    raise SystemExit(f"too many missing tickers, not writing: {missing}")
DATA.mkdir(exist_ok=True)
new_txt = json.dumps(data, ensure_ascii=False, separators=(",",":"))
if (DATA / "top50.json").exists() and (DATA / "top50.json").read_text() == new_txt:
    print("no change"); sys.exit(0)
(DATA / "top50.json").write_text(new_txt)
meta = {"built_at_kst": datetime.now(KST).strftime("%Y-%m-%d %H:%M KST"), "top50_source": source,
        "first_date": data["d"][0], "last_date": data["d"][-1], "n_stocks": len(out), "n_top50": sum(1 for o in out if o["rank"]), "missing": missing,
        "coverage": {s["t"]: data["d"][s["i0"]] for s in out}, "price_basis": "Yahoo Adj Close (배당·분할 반영) → USD 환산"}
json.dump(meta, open(DATA / "meta.json","w"), ensure_ascii=False, indent=1)
print(json.dumps({k: meta[k] for k in ["first_date","last_date","n_stocks","missing"]}, ensure_ascii=False))
