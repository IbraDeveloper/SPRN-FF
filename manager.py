"""يحدّث data.json تلقائياً من تعليقات YouTube. التشغيل: python manager.py"""
import json
from datetime import datetime, timedelta, timezone
import os
import shutil
import sys
import urllib.error
import urllib.parse
import urllib.request

# ==========================================
# ⚙️ إعدادات النقاط والرتب (عدّل الأرقام هنا فقط مستقبلاً)
# ==========================================
SETTINGS = {
    "normal_comment_pts": 3,   # نقاط التعليق العادي المفيد
    "golden_comment_pts": 6,   # نقاط التعليق الذهبي (أو اللي عليه قلب)
    "min_comment_chars": 4     # أقل عدد أحرف لقبول التعليق ومنع السبام
}

DATA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "data.json")

ARABIC_MONTHS = {
    1: "يناير", 2: "فبراير", 3: "مارس", 4: "أبريل",
    5: "مايو", 6: "يونيو", 7: "يوليو", 8: "أغسطس",
    9: "سبتمبر", 10: "أكتوبر", 11: "نوفمبر", 12: "ديسمبر"
}

CHANNEL = "@SPRN_FF"
GOLDEN_FIRST = 10
TZ = timezone(timedelta(hours=3))  # توقيت سوريا
KEY_FILE = os.path.join(os.path.dirname(DATA_FILE), "api_key.txt")

def get_current_month():
    now = datetime.now(TZ)
    return f"{ARABIC_MONTHS[now.month]} {now.year}"

def load_data():
    data = {}
    if os.path.exists(DATA_FILE):
        try:
            with open(DATA_FILE, "r", encoding="utf-8-sig") as f:
                data = json.load(f)
            if not isinstance(data, dict):
                raise ValueError("بنية غير صحيحة")
        except (OSError, ValueError) as e:
            # لا نكتب فوق ملف تالف حتى لا تضيع النقاط
            sys.exit(f"❌ تعذّرت قراءة data.json: {e}\nصلّحه أو استرجع data.json.bak")
    # الشهر المحفوظ لا يتغير إلا عند التصفير
    data.setdefault("current_month", get_current_month())
    data.setdefault("users", {})
    data.setdefault("hall_of_fame", [])
    return data

def save_data(data):
    if os.path.exists(DATA_FILE):
        shutil.copy2(DATA_FILE, DATA_FILE + ".bak")
    tmp = DATA_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=4)
    os.replace(tmp, DATA_FILE)
    print("✅ تم حفظ وتحديث ملف data.json بنجاح!")

def is_valid_comment(text):
    cleaned = "".join(c for c in text if c.isalnum())
    return len(cleaned) >= SETTINGS["min_comment_chars"]

class CommentsOff(Exception):
    pass


def api(endpoint, **params):
    key = os.environ.get("YT_API_KEY")  # على GitHub Actions
    if not key:
        try:
            with open(KEY_FILE, encoding="utf-8-sig") as f:
                key = f.read()
        except OSError:
            sys.exit("❌ اعمل ملف api_key.txt بمجلد data والصق فيه المفتاح.")
    params["key"] = key.strip()
    url = f"https://www.googleapis.com/youtube/v3/{endpoint}?{urllib.parse.urlencode(params)}"
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        if "commentsDisabled" in body:
            raise CommentsOff
        if "playlistNotFound" in body:  # قناة ما فيها فيديوهات
            return {}
            
        print(f"⚠️ تنبيه من YouTube ({e.code}): {body}")
        return {}
        
    except OSError:
        sys.exit("❌ ما في اتصال. تأكد من النت أو الـVPN.")


def pages(endpoint, **params):
    while True:
        res = api(endpoint, maxResults=100 if endpoint == "commentThreads" else 50, **params)
        yield from res.get("items", [])
        if "nextPageToken" not in res:
            return
        params["pageToken"] = res["nextPageToken"]


def season(label):
    name, year = label.split()
    number = next(n for n, m in ARABIC_MONTHS.items() if m == name)
    return int(year), number


def find_user(users, cid, name):
    """يعرف المتابع بمعرّف قناته حتى لو غيّر اسمه."""
    old = next((n for n, u in users.items() if u.get("channel_id") == cid), None)
    if old is None and name in users and not users[name].get("channel_id"):
        old = name
    if name in users and old != name:  # اسم مستعمل من حساب تاني
        name = f"{name} ({cid[-4:]})"
    user = users.pop(old) if old else users.get(name, {"points": 0, "videos": []})
    user["channel_id"] = cid
    users[name] = user
    return name, user


def sync(data):
    """يضيف نقاط تعليقات الموسم المحفوظ في data."""
    wanted = season(data["current_month"])
    found = api("channels", part="contentDetails", forHandle=CHANNEL).get("items")
    if not found:
        sys.exit("❌ ما لقيت القناة.")
    me = found[0]["id"]
    uploads = found[0]["contentDetails"]["relatedPlaylists"]["uploads"]
    added = 0

    for video in pages("playlistItems", part="contentDetails", playlistId=uploads):
        vid = video["contentDetails"]["videoId"]
        try:
            threads = list(pages("commentThreads", part="snippet", videoId=vid,
                                 textFormat="plainText", order="time"))
        except CommentsOff:
            continue
        comments = [t["snippet"]["topLevelComment"]["snippet"] for t in threads]
        seen = []  # أصحاب التعليقات المفيدة بالترتيب الزمني
        for c in sorted(comments, key=lambda c: c["publishedAt"]):
            cid = c.get("authorChannelId", {}).get("value")
            if not cid or cid == me or cid in seen or not is_valid_comment(c["textDisplay"]):
                continue
            seen.append(cid)
            when = datetime.fromisoformat(c["publishedAt"].replace("Z", "+00:00")).astimezone(TZ)
            if (when.year, when.month) != wanted:
                continue
            name, user = find_user(data["users"], cid, c["authorDisplayName"])
            if vid in user["videos"]:
                continue
            golden = len(seen) <= GOLDEN_FIRST
            user["points"] += SETTINGS["golden_comment_pts" if golden else "normal_comment_pts"]
            user["videos"].append(vid)
            added += 1

    print(f"✨ انحسبت {added} تعليقات جديدة لموسم {data['current_month']}.")


def reset_month(data):
    users_list = [{"name": k, "points": v["points"]} for k, v in data["users"].items()]
    sorted_users = sorted(users_list, key=lambda x: x["points"], reverse=True)

    if not users_list:
        print("⚠️ لا توجد نقاط لأرشفتها.")
        return

    elites = [u["name"] for u in sorted_users if u["points"] >= 120][:5]
    pro = next((u["name"] for u in sorted_users if 70 <= u["points"] < 120), "لا يوجد")
    mid = next((u["name"] for u in sorted_users if 30 <= u["points"] < 70), "لا يوجد")
    beg = next((u["name"] for u in sorted_users if 10 <= u["points"] < 30), "لا يوجد")

    archive = {
        "month": data["current_month"],
        "elites": elites,
        "pro_winner": pro,
        "mid_winner": mid,
        "beg_winner": beg
    }
    data["hall_of_fame"].insert(0, archive)
    data["users"] = {}
    new_month = get_current_month()
    if new_month == archive["month"]:  # تصفير قبل انتهاء الشهر
        now = datetime.now(TZ)
        year, month = (now.year + 1, 1) if now.month == 12 else (now.year, now.month + 1)
        new_month = f"{ARABIC_MONTHS[month]} {year}"
    data["current_month"] = new_month
    print(f"🏆 تم أرشفة أبطال شهر ({archive['month']}) وتصفير النقاط لبداية جديدة!")

def main():
    data = load_data()
    now = datetime.now(TZ)
    # انتهى الشهر؟ نكمل حسابه ثم نؤرشفه ونصفّر
    if season(data["current_month"]) < (now.year, now.month):
        sync(data)
        if data["users"]:
            reset_month(data)
        data["current_month"] = get_current_month()
    sync(data)
    save_data(data)


if __name__ == "__main__":
    main()
