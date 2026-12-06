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
import argparse, json, sys, re, urllib.request
from datetime import datetime, timedelta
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
