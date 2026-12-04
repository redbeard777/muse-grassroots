#!/usr/bin/env python3
"""Read-only local Phyphox capture, using Python standard library."""
import argparse,csv,ipaddress,json,math,time
from urllib.parse import urlsplit,urlencode
from urllib.request import build_opener,ProxyHandler,HTTPRedirectHandler
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs): raise RuntimeError("Redirect refused")
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("url")
    p.add_argument("--list",action="store_true")
    p.add_argument("--time",default="acc_time")
    p.add_argument("--channels",nargs="+",default=["accX","accY","accZ"])
    p.add_argument("--output",default="phyphox-live.csv")
    p.add_argument("--seconds",type=float,default=600)
    p.add_argument("--interval",type=float,default=1)
    a=p.parse_args()
    u=urlsplit(a.url)
    try: ip=ipaddress.IPv4Address(u.hostname or "")
    except ValueError: p.error("Enter Phyphox's private IPv4 HTTP URL")
    if u.scheme!="http" or u.username or u.password or u.path not in ("","/") or u.query or u.fragment or not any(ip in ipaddress.ip_network(n) for n in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")): p.error("Private LAN only")
    keys=[a.time]+a.channels
    if not 1<=a.seconds<=86400 or not .25<=a.interval<=30 or len(keys)>17 or len(set(keys))!=len(keys): p.error("Invalid capture settings")
    opener=build_opener(ProxyHandler({}),NoRedirect())
    def get(path):
        with opener.open("http://"+u.netloc+path,timeout=5) as f:
            data=f.read(16*1024*1024+1)
            if len(data)>16*1024*1024: raise RuntimeError("Response too large")
            return json.loads(data)
    config=get("/config")
    if a.list: print(json.dumps(config,indent=2));return
    if not set(keys)<={b["name"] for b in config["buffers"]}: p.error("Unknown buffer names. Use --list.")
    last=None;session=None;total=0;end=time.monotonic()+a.seconds
    with open(a.output,"x",newline="",encoding="utf-8") as f:
        w=csv.writer(f);w.writerow(["Time (s)"]+a.channels);f.flush()
        try:
            while time.monotonic()<end:
                if last is not None:
                    probe=get("/get?"+urlencode({a.time:""}))
                    t=probe["buffer"][a.time]["buffer"]
                    if probe["status"]["session"]!=session or not t or not isinstance(t[-1],(float,int)) or t[-1]<last: raise RuntimeError("Experiment reset; start new capture")
                q={k:("full" if last is None else str(last) if k==a.time else str(last)+"|"+a.time) for k in keys}
                r=get("/get?"+urlencode(q));sid=r["status"]["session"]
                if session is not None and session!=sid: raise RuntimeError("Experiment changed")
                session=sid
                arrays=[r["buffer"][k]["buffer"] for k in keys]
                if len({len(v) for v in arrays})!=1: raise RuntimeError("Buffers not aligned")
                batch=list(zip(*arrays))
                if any(not isinstance(x,(float,int)) or not math.isfinite(x) for row in batch for x in row): raise RuntimeError("Nonfinite data")
                if any(batch[i][0]<=batch[i-1][0] for i in range(1,len(batch))): raise RuntimeError("Nonmonotonic time")
                if last is not None: batch=[row for row in batch if row[0]>last]
                if batch:
                    if last is not None and batch[0][0]-last>.1: print("Warning: gap >100 ms",flush=True)
                    w.writerows(batch);f.flush();total+=len(batch);last=batch[-1][0]
                    print(f"{total} rows | t={last:.3f}s | {batch[-1][1:]}",flush=True)
                time.sleep(a.interval)
        except KeyboardInterrupt: pass
        finally: print(f"Saved {total} rows to {a.output}",flush=True)
if __name__=="__main__": main()
