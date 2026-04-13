var signInstance = null;
var cachedFactory = null;
var unifiedSignMethod = null;

function toStr(v) {
    return (v === null || v === undefined) ? "" : String(v);
}

Java.perform(function () {
    var SSLContext = Java.use('javax.net.ssl.SSLContext');
    var X509TrustManager = Java.use('javax.net.ssl.X509TrustManager');

    // ===== SSL Pinning Bypass =====
    var TrustManagers = null;
    try {
        var TrustManager = Java.registerClass({
            name: 'org.wooyun.TrustManager',
            implements: [X509TrustManager],
            methods: {
                checkClientTrusted: function (chain, authType) {},
                checkServerTrusted: function (chain, authType) {},
                getAcceptedIssuers: function () { return []; }
            }
        });
        TrustManagers = [TrustManager.$new()];
    } catch (e) {
        console.log("[-] TrustManager register failed: " + e);
    }

    try {
        SSLContext.init.overload(
            '[Ljavax.net.ssl.KeyManager;',
            '[Ljavax.net.ssl.TrustManager;',
            'java.security.SecureRandom'
        ).implementation = function (km, tm, sr) {
            this.init(km, TrustManagers || tm, sr);
        };
    } catch (e) {
        console.log("[-] SSLContext.init hook failed: " + e);
    }

    try {
        Java.use('okhttp3.CertificatePinner')
            .check.overload('java.lang.String', 'java.util.List')
            .implementation = function () {};
    } catch (e) {}

    try {
        Java.use("com.android.org.conscrypt.TrustManagerImpl")
            .verifyChain.implementation = function (c) { return c; };
    } catch (e) {}

    try {
        var H = Java.use("javax.net.ssl.HttpsURLConnection");
        H.setDefaultHostnameVerifier.implementation = function () {};
        H.setSSLSocketFactory.implementation = function () {};
        H.setHostnameVerifier.implementation = function () {};
    } catch (e) {}

    console.log("[+] SSL Pinning bypass loaded");
});

// ===== 捕获实例: hook getUnifiedSign 但只拦截一次, 然后立即摘掉 hook =====
function hookAndCapture() {
    var hooked = false;

    Java.perform(function () {
        Java.enumerateClassLoaders({
            onMatch: function (loader) {
                if (hooked) return;

                try {
                    var factory = Java.ClassFactory.get(loader);
                    var InnerSignImpl = factory.use("mtopsdk.security.InnerSignImpl");

                    var methodRef = InnerSignImpl.getUnifiedSign.overload(
                        'java.util.HashMap',
                        'java.util.HashMap',
                        'java.lang.String',
                        'java.lang.String',
                        'boolean',
                        'java.lang.String'
                    );

                    unifiedSignMethod = methodRef;

                    methodRef.implementation = function (h1, h2, s1, s2, z, s3) {
                        signInstance = this;
                        cachedFactory = factory;
                        console.log("[+] Captured InnerSignImpl instance!");

                        // 立即摘掉 hook, 恢复原始方法
                        methodRef.implementation = null;
                        console.log("[+] Hook removed, original method restored.");

                        // 调用原始方法
                        return methodRef.call(this, h1, h2, s1, s2, z, s3);
                    };

                    hooked = true;
                    console.log("[+] getUnifiedSign hooked, waiting for first call...");
                } catch (e) {}
            },
            onComplete: function () {}
        });
    });

    if (!hooked) {
        console.log("[-] Class not loaded yet, retrying...");
        setTimeout(hookAndCapture, 2000);
    }
}

setTimeout(hookAndCapture, 3000);

// ===== RPC =====
rpc.exports = {
    ping: function () {
        return signInstance !== null ? "ready" : "not ready";
    },

    sign: function (api, version, data, utdid, uid, sid, timestamp, appkey, ttid, useWua) {
        var result = {};

        Java.perform(function () {
            try {
                // send("sign(): entered");

                if (!signInstance) {
                    result = { error: "signInstance is null" };
                    return;
                }
                if (!cachedFactory) {
                    result = { error: "cachedFactory is null" };
                    return;
                }
                if (!unifiedSignMethod) {
                    result = { error: "unifiedSignMethod is null" };
                    return;
                }

                // send("sign(): before use HashMap");
                var HashMap = cachedFactory.use("java.util.HashMap");
                // send("sign(): HashMap loaded");

                var hashMap = HashMap.$new();
                // send("sign(): hashMap created");

                hashMap.put("api", api || "");
                hashMap.put("v", version || "1.0");
                hashMap.put("data", data || "{}");
                hashMap.put("utdid", utdid || "");
                hashMap.put("uid", uid || "");
                hashMap.put("sid", sid || "");
                hashMap.put("t", timestamp || String(Math.floor(Date.now() / 1000)));
                hashMap.put("appKey", appkey || "21407387");
                hashMap.put("ttid", ttid || "700502@fleamarket_android_7.25.80");
                hashMap.put("deviceId", "");
                hashMap.put("lat", "0");
                hashMap.put("lng", "0");
                hashMap.put("extdata", "openappkey=DEFAULT_AUTH");
                hashMap.put("x-features", "27");
                // send("sign(): hashMap filled");

                var hashMap2 = HashMap.$new();
                hashMap2.put("pageId", "");
                hashMap2.put("pageName", "");
                // send("sign(): hashMap2 filled");

                // send("typeof unifiedSignMethod.call = " + typeof unifiedSignMethod.call);
                // send("typeof signInstance = " + typeof signInstance);

                var signResult = unifiedSignMethod.call(
                    signInstance,
                    hashMap,
                    hashMap2,
                    appkey || "21407387",
                    "",
                    !!useWua,
                    "r_1"
                );
                // send("sign(): getUnifiedSign returned");

                if (signResult == null) {
                    result = { error: "getUnifiedSign returned null" };
                    return;
                }

                // 先打印返回对象特征，便于进一步排查
                try {
                    // send("signResult class = " + signResult.$className);
                } catch (e) {
                    // send("signResult class = <unknown>");
                }

                try {
                    // send("typeof signResult.get = " + typeof signResult.get);
                } catch (e) {
                    // send("typeof signResult.get = <error>");
                }

                try {
                    // send("typeof signResult.entrySet = " + typeof signResult.entrySet);
                } catch (e) {
                    // send("typeof signResult.entrySet = <error>");
                }

                // 不再用 entrySet().iterator()，直接按 key 取
                result = {
                    "x-sign": "",
                    "x-sgext": "",
                    "x-mini-wua": "",
                    "x-umt": "",
                    "x-wua": "",
                    "wua": ""
                };

                try {
                    result["x-sign"] = toStr(signResult.get("x-sign"));
                } catch (e) {
                    // send("read x-sign failed: " + e);
                }

                try {
                    result["x-sgext"] = toStr(signResult.get("x-sgext"));
                } catch (e) {
                    // send("read x-sgext failed: " + e);
                }

                try {
                    result["x-mini-wua"] = toStr(signResult.get("x-mini-wua"));
                } catch (e) {
                    // send("read x-mini-wua failed: " + e);
                }

                try {
                    result["x-umt"] = toStr(signResult.get("x-umt"));
                } catch (e) {
                    // send("read x-umt failed: " + e);
                }

                try {
                    result["x-wua"] = toStr(signResult.get("x-wua"));
                } catch (e) {
                    // send("read x-wua failed: " + e);
                }

                try {
                    result["wua"] = toStr(signResult.get("wua"));
                } catch (e) {
                    // send("read wua failed: " + e);
                }

                // send("sign result keys parsed");
                // send(JSON.stringify(result));
            } catch (e) {
                result = {
                    error: String(e),
                    stack: e.stack ? String(e.stack) : ""
                };
                // send("sign(): exception => " + String(e));
                if (e.stack) {
                    // send("sign(): stack => " + String(e.stack));
                }
            }
        });

        return result;
    }
};