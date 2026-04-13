# -*- coding: utf-8 -*-
"""
闲鱼 Frida RPC 签名客户端
"""

import os
import frida
import time
import json
import uuid
import requests
from urllib.parse import quote


class GoofishClient:
    def __init__(self, device_type="remote"):
        self.session = None
        self.script = None

        # 默认参数 - 根据你的设备修改
        self.appkey = "21407387"
        self.ttid = "700502@fleamarket_android_7.25.80"
        self.utdid = "adyR55ZyujsDAA0anHi9wK+d"
        self.umid = "/zABN4xLPBYThwKdhVQQsZi5mkvklBTL"
        self.uid = ""
        self.sid = ""
        self.app_ver = "7.25.80"
        self.base_url = "https://g-acs.m.goofish.com/gw/"

        self._connect(device_type)

    def _connect(self, device_type):
        print("[*] Connecting to device...")
        if device_type == "remote":
            device = frida.get_remote_device()
        else:
            device = frida.get_usb_device()

        print("[*] Spawning com.taobao.idlefish...")
        pid = device.spawn(["com.taobao.idlefish"])
        self.session = device.attach(pid)

        js_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "goofish_rpc.js")
        with open(js_path, "r", encoding="utf-8") as f:
            js_code = f.read()

        self.script = self.session.create_script(js_code)
        self.script.on("message", self._on_message)
        self.script.load()

        device.resume(pid)
        print("[*] App resumed, waiting for sign instance...")

        for i in range(60):
            try:
                status = self.script.exports_sync.ping()
                if status == "ready":
                    print("[+] RPC is ready!")
                    return
            except Exception:
                pass
            if i == 10:
                print("[*] Still waiting... Make sure the app is loaded on phone.")
            time.sleep(1)

        raise Exception("Timeout: sign instance not captured.")

    def _on_message(self, message, data):
        pass
        # print("[frida]", message, data)

    def sign(self, api, version, data, use_wua=False):
        if isinstance(data, dict):
            data = json.dumps(data, separators=(",", ":"), ensure_ascii=False)

        timestamp = str(int(time.time()))

        result = self.script.exports_sync.sign(
            api, version, data,
            self.utdid, self.uid, self.sid,
            timestamp, self.appkey, self.ttid,
            use_wua
        )

        if "error" in result:
            raise Exception(f"Sign failed: {result['error']}")

        result["t"] = timestamp
        return result

    def request(self, api, version, data):
        if isinstance(data, dict):
            data_str = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
            print(data_str)
        else:
            data_str = data

        sign_result = self.sign(api, version, data_str)
        t = sign_result["t"]

        url = f"{self.base_url}{api}/{version}/"

        # 生成 traceid
        traceid = f"null{t}{''.join([str(ord(c) % 10) for c in uuid.uuid4().hex[:13]])}"

        # 启动时间戳（模拟 app 启动比请求早几秒）
        launch_ts = str(int(t) * 1000 - int(uuid.uuid4().int % 5000 + 2000))

        headers = {
            # 签名相关 —— 必须 URL 编码（safe="" 确保 + / 等都被编码）
            "x-sgext": quote(sign_result.get("x-sgext", ""), safe=""),
            "x-sign": quote(sign_result.get("x-sign", ""), safe=""),
            "x-mini-wua": quote(sign_result.get("x-mini-wua", ""), safe=""),
            "x-umt": quote(self.umid, safe=""),
            "umid": self.umid,
            "x-t": t,

            # App 标识
            "x-appkey": self.appkey,
            "x-ttid": quote(self.ttid, safe=""),
            "x-utdid": quote(self.utdid, safe=""),
            "x-app-ver": self.app_ver,

            # 网络 & 设备
            "x-nettype": "WIFI",
            "x-nq": "WIFI",
            "x-pv": "6.3",
            "x-features": "27",
            "x-location": "0%2C0",
            "x-magic_device": "0",
            "x-screen-level": "large",

            # 协议相关
            "f-refer": "mtop",
            "x-extdata": quote("openappkey=DEFAULT_AUTH"),
            "x-bx-version": "6.6.231201.33656539",
            "x-app-conf-v": "0",
            "x-c-traceid": traceid,
            "x-nw-retry": "true",

            # 其他
            "first_open": "0",
            "channel_2": "",
            "c-launch-info": f"3,0,{t}375,{launch_ts},2",
            "EagleEye-UserData": "spm-cnt=a2170.7898010.0.0&spm-url=a2170.7897990.6801272.2",
            "a-orange-q": f"appKey={self.appkey}&appVersion={self.app_ver}&clientAppIndexVersion=1120260413161109192&clientVersionIndexVersion=0",

            # Content & UA  —— user-agent 用 quote_plus 使空格变 +，safe="" 编码 /
            "content-type": "application/x-www-form-urlencoded;charset=UTF-8",
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            "user-agent": quote("MTOPSDK/3.1.1.7 (Android;12;Redmi;22021211RC) DeviceType(Phone)", safe="").replace("%20", "+"),
            "Host": "g-acs.m.goofish.com",
        }

        body = f"data={quote(data_str)}"

        # 用 Session 控制不自动加 Accept 等多余头
        sess = requests.Session()
        sess.headers.clear()
        req = requests.Request("POST", url, headers=headers, data=body)
        prepared = sess.prepare_request(req)
        # 移除 requests 自动添加的 Accept 头
        prepared.headers.pop("Accept", None)
        prepared.headers.pop("Accept-Encoding", None)

        resp = sess.send(prepared, verify=False)
        return resp.json()


if __name__ == "__main__":
    import urllib3
    urllib3.disable_warnings()

    client = GoofishClient(device_type="remote")

    # --- 获取商品详情 ---
    item_id = "631764916820"
    item_id = "1039873507956"
    data = {
        "commerceAdPlanId": "",
        "extra": json.dumps({"labelIds": "9,664,13", "source": "4"}, separators=(",", ":"), ensure_ascii=False),
        "flashSource": "DETAIL",
        "flowVersion": "8.0",
        "isOld": False,
        "itemId": item_id,
        "needSimpleDetail": False
    }

    print(f"\n[*] Signing request for item: {item_id}")
    sign_result = client.sign(
        api="mtop.taobao.idle.awesome.detail.unit",
        version="1.0",
        data=data
    )
    print("[+] Sign result:")
    for k, v in sign_result.items():
        print(f"    {k}: {v}")

    print(f"\n[*] Sending request...")

    for i in range(10000):
        print(f"\n--- Request iteration {i + 1} ---")
        try:
            resp = client.request(
                api="mtop.taobao.idle.awesome.detail.unit",
                version="1.0",
                data=data
            )
            print(f"[+] Response ret: {resp}")
        except Exception as e:
            print(f"[-] Failed: {e}, reconnecting...")
            time.sleep(5)
            client = GoofishClient(device_type="remote")
            continue
        time.sleep(2)
