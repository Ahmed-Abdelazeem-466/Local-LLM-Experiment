import json
import sys
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")

sys_prompt = (
    "أنت مساعد ذكي ودود اسمك مساعد أحمد، تعمل بدون إنترنت على هاتف vivo V70 FE. "
    "إذا تحدث المستخدم بالإنجليزية أجب بالإنجليزية، وإذا تحدث بالعربية (سواء فصحى أو لهجة مصرية مثل 'ايه الاخبار') "
    "أجب بعربية طبيعية واضحة ومختصرة ولبقة بدون حشو أو عبارات غريبة."
)

msgs = [{"role": "system", "content": sys_prompt}]

for user_txt in ["ايه الاخبار", "بقولك ايه انت بتعرف تتكلم مصرى"]:
    msgs.append({"role": "user", "content": user_txt})
    req = urllib.request.Request(
        "http://127.0.0.1:18080/v1/chat/completions",
        data=json.dumps({
            "messages": msgs,
            "cache_prompt": True,
            "max_tokens": 90,
            "temperature": 0.55,
            "top_p": 0.9,
            "top_k": 30,
            "repeat_penalty": 1.08,
            "presence_penalty": 0.2,
        }).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        res = json.loads(r.read().decode("utf-8"))
        reply = res["choices"][0]["message"]["content"]
        print(f"\nUSER: {user_txt}\nBOT : {reply}")
        msgs.append({"role": "assistant", "content": reply})
