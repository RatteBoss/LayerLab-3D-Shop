"""LayerLab: python3 server.py. Set LAYERLAB_ADMIN_TOKEN for a persistent admin key."""
import base64, hmac, json, os, secrets, sqlite3, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, unquote

ROOT=Path(__file__).resolve().parent
DB=Path(os.environ.get("LAYERLAB_DB",str(ROOT/"anfragen.sqlite3")))
TOKEN=os.environ.get("LAYERLAB_ADMIN_TOKEN") or secrets.token_urlsafe(24)

def connect():
    db=sqlite3.connect(DB,timeout=10)
    db.row_factory=sqlite3.Row
    db.execute("CREATE TABLE IF NOT EXISTS anfragen (id TEXT PRIMARY KEY, key TEXT, data TEXT, antwort TEXT, preis REAL, zeit REAL)")
    return db

class Handler(BaseHTTPRequestHandler):
    def reply(self,status,data):
        body=json.dumps(data,ensure_ascii=False).encode()
        self.send_response(status);self.send_header("Content-Type","application/json; charset=utf-8")
        self.send_header("Cache-Control","no-store");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
    def admin(self):
        return hmac.compare_digest(self.headers.get("Authorization",""),"Bearer "+TOKEN)
    def do_GET(self):
        path=urlparse(self.path).path
        if path=="/api/health":return self.reply(200,{"ok":True})
        if path=="/api/admin/anfragen":
            if not self.admin():return self.reply(403,{"error":"Admin-Schlüssel ungültig"})
            with connect() as db:
                rows=db.execute("SELECT id,data,antwort,preis,zeit FROM anfragen ORDER BY zeit DESC").fetchall()
            return self.reply(200,[dict(id=x["id"],**json.loads(x["data"]),antwort=x["antwort"],preis=x["preis"],zeit=x["zeit"]) for x in rows])
        if path.startswith("/api/anfragen/"):
            ident=path.rsplit("/",1)[-1]
            with connect() as db: x=db.execute("SELECT * FROM anfragen WHERE id=?",(ident,)).fetchone()
            if not x or not hmac.compare_digest(self.headers.get("Authorization",""),"Bearer "+x["key"]):
                return self.reply(404,{"error":"Anfrage nicht gefunden"})
            return self.reply(200,dict(id=x["id"],**json.loads(x["data"]),antwort=x["antwort"],preis=x["preis"],zeit=x["zeit"]))
        rel=unquote(path).lstrip("/") or "index.html"
        file=(ROOT/rel).resolve()
        allowed={".html",".css",".js",".svg",".png",".jpg",".jpeg",".webp"}
        if not file.is_relative_to(ROOT) or file.suffix.lower() not in allowed or not file.is_file():
            return self.reply(404,{"error":"Nicht gefunden"})
        import mimetypes
        body=file.read_bytes();self.send_response(200)
        self.send_header("Content-Type",mimetypes.guess_type(str(file))[0] or "application/octet-stream")
        self.send_header("X-Content-Type-Options","nosniff");self.send_header("Content-Length",str(len(body)));self.end_headers();self.wfile.write(body)
    def do_POST(self):
        origin=self.headers.get("Origin")
        if origin and urlparse(origin).netloc!=self.headers.get("Host"):
            return self.reply(403,{"error":"Fremder Ursprung"})
        try:
            n=int(self.headers.get("Content-Length",0))
            if not 0<n<=9_000_000:raise ValueError("Anfrage zu groß")
            data=json.loads(self.rfile.read(n))
            path=urlparse(self.path).path
            if path=="/api/anfragen":
                name=str(data.get("name","")).strip()[:80];idee=str(data.get("idee","")).strip()[:3000]
                bilder=data.get("bilder",[])
                if not name or not idee or not isinstance(bilder,list) or len(bilder)>3:raise ValueError("Bitte Angaben prüfen")
                for b in bilder:
                    if not isinstance(b,str) or not any(b.startswith("data:image/"+t+";base64,") for t in ("png","jpeg","webp")):raise ValueError("Ungültiges Bild")
                    raw=base64.b64decode(b.split(",",1)[1],validate=True)
                    if len(raw)>2_000_000:raise ValueError("Bild zu groß")
                ident=secrets.token_urlsafe(12);key=secrets.token_urlsafe(24)
                with connect() as db:db.execute("INSERT INTO anfragen VALUES (?,?,?,?,?,?)",(ident,key,json.dumps({"name":name,"idee":idee,"bilder":bilder}),None,None,time.time()))
                return self.reply(201,{"id":ident,"key":key})
            if path.startswith("/api/admin/antwort/"):
                if not self.admin():return self.reply(403,{"error":"Admin-Schlüssel ungültig"})
                ident=path.rsplit("/",1)[-1];text=str(data.get("antwort","")).strip()[:3000];price=float(data["preis"])
                import math
                if not text or not math.isfinite(price) or not 0<=price<=100000:raise ValueError("Ungültige Antwort")
                with connect() as db:
                    cur=db.execute("UPDATE anfragen SET antwort=?,preis=? WHERE id=?",(text,price,ident))
                    if not cur.rowcount:return self.reply(404,{"error":"Anfrage fehlt"})
                return self.reply(200,{"ok":True})
            return self.reply(404,{"error":"Nicht gefunden"})
        except (ValueError,TypeError,KeyError,AttributeError) as e:
            return self.reply(400,{"error":str(e)})
    def log_message(self,*args):pass

if __name__=="__main__":
    host=os.environ.get("LAYERLAB_HOST","127.0.0.1");port=int(os.environ.get("PORT","8080"))
    print(f"LayerLab http://{host}:{port}",flush=True)
    print("Admin-Schlüssel:",TOKEN,flush=True)
    ThreadingHTTPServer((host,port),Handler).serve_forever()
