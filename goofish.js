Java.perform(function() {

/*
hook list:
1.SSLcontext
2.okhttp
3.webview
4.XUtils
5.httpclientandroidlib
6.JSSE
7.network_security_config (android 7.0+)
8.Apache Http client (support partly)
9.OpenSSLSocketImpl
10.TrustKit
11.Cronet
*/

	var X509TrustManager = Java.use('javax.net.ssl.X509TrustManager');
	var HostnameVerifier = Java.use('javax.net.ssl.HostnameVerifier');
	var SSLContext = Java.use('javax.net.ssl.SSLContext');
	var quiet_output = false;

	function quiet_send(data) {
		if (quiet_output) {
			return;
		}
		send(data);
	}

	// Implement a new TrustManager
	var X509Certificate = Java.use("java.security.cert.X509Certificate");
	var TrustManager;
	try {
		TrustManager = Java.registerClass({
			name: 'org.wooyun.TrustManager',
			implements: [X509TrustManager],
			methods: {
				checkClientTrusted: function(chain, authType) {},
				checkServerTrusted: function(chain, authType) {},
				getAcceptedIssuers: function() {
					return [];
				}
			}
		});
	} catch (e) {
		quiet_send("registerClass from X509TrustManager >>>>>>>> " + e.message);
	}

	// Prepare the TrustManagers array to pass to SSLContext.init()
	// [FIX] 如果 registerClass 失败，TrustManager 是 undefined，必须兜底
	var TrustManagers = null;
	var EmptySSLFactory = null;

	if (TrustManager) {
		try {
			TrustManagers = [TrustManager.$new()];
			var TLS_SSLContext = SSLContext.getInstance("TLS");
			TLS_SSLContext.init(null, TrustManagers, null);
			EmptySSLFactory = TLS_SSLContext.getSocketFactory();
			send('Custom, Empty TrustManager ready');
		} catch (e) {
			quiet_send("TrustManager init failed: " + e.message);
		}
	} else {
		quiet_send("TrustManager registerClass failed, skipping SSLContext/TrustManager setup");
	}

	/*** SSLContext.init() — 加了 try/catch 保护，防止在 native 线程中炸 ***/
	var SSLContext_init = SSLContext.init.overload(
		'[Ljavax.net.ssl.KeyManager;', '[Ljavax.net.ssl.TrustManager;', 'java.security.SecureRandom');

	SSLContext_init.implementation = function(keyManager, trustManager, secureRandom) {
		quiet_send('Overriding SSLContext.init() with the custom TrustManager');
		if (TrustManagers) {
			SSLContext_init.call(this, keyManager, TrustManagers, secureRandom);
		} else {
			// TrustManager 没注册成功，放行原始调用
			SSLContext_init.call(this, keyManager, trustManager, secureRandom);
		}
	};

	/*** okhttp3.x unpinning ***/
	try {
		var CertificatePinner = Java.use('okhttp3.CertificatePinner');
		quiet_send('OkHTTP 3.x Found');

		CertificatePinner.check.overload('java.lang.String', 'java.util.List').implementation = function() {
			quiet_send('OkHTTP 3.x check() called. Not throwing an exception.');
		};

	} catch (err) {
		// [FIX] 原来 indexOf === 0 逻辑反了，ClassNotFoundException 时反而 throw
		// 正确逻辑：不是 ClassNotFoundException 才 throw
		if (err.message.indexOf('ClassNotFoundException') === -1) {
			throw new Error(err);
		}
	}

	// Appcelerator Titanium PinningTrustManager
	try {
		var PinningTrustManager = Java.use('appcelerator.https.PinningTrustManager');
		send('Appcelerator Titanium Found');

		PinningTrustManager.checkServerTrusted.implementation = function() {
			quiet_send('Appcelerator checkServerTrusted() called. Not throwing an exception.');
		};

	} catch (err) {
		// [FIX] 同上
		if (err.message.indexOf('ClassNotFoundException') === -1) {
			throw new Error(err);
		}
	}

	/*** okhttp (v2) unpinning ***/
	try {
		var OkHttpClient = Java.use("com.squareup.okhttp.OkHttpClient");
		OkHttpClient.setCertificatePinner.implementation = function(certificatePinner) {
			quiet_send("OkHttpClient.setCertificatePinner Called!");
			return this;
		};

		var CertificatePinner = Java.use("com.squareup.okhttp.CertificatePinner");
		CertificatePinner.check.overload('java.lang.String', '[Ljava.security.cert.Certificate;').implementation = function(p0, p1) {
			quiet_send("okhttp Called! [Certificate]");
			return;
		};
		CertificatePinner.check.overload('java.lang.String', 'java.util.List').implementation = function(p0, p1) {
			quiet_send("okhttp Called! [List]");
			return;
		};
	} catch (e) {
		quiet_send("com.squareup.okhttp not found");
	}

	/*** WebView Hooks ***/
	try {
		var WebViewClient = Java.use("android.webkit.WebViewClient");

		WebViewClient.onReceivedSslError.implementation = function(webView, sslErrorHandler, sslError) {
			quiet_send("WebViewClient onReceivedSslError invoke");
			sslErrorHandler.proceed();
		};

		WebViewClient.onReceivedError.overload('android.webkit.WebView', 'int', 'java.lang.String', 'java.lang.String').implementation = function(a, b, c, d) {
			quiet_send("WebViewClient onReceivedError invoked");
		};

		WebViewClient.onReceivedError.overload('android.webkit.WebView', 'android.webkit.WebResourceRequest', 'android.webkit.WebResourceError').implementation = function() {
			quiet_send("WebViewClient onReceivedError invoked");
		};
	} catch (e) {
		quiet_send("WebViewClient hooks failed: " + e.message);
	}

	/*** JSSE Hooks ***/
	try {
		var HttpsURLConnection = Java.use("javax.net.ssl.HttpsURLConnection");

		// [FIX] 这三个都是 void 方法，不能 return null
		HttpsURLConnection.setDefaultHostnameVerifier.implementation = function(hostnameVerifier) {
			quiet_send("HttpsURLConnection.setDefaultHostnameVerifier invoked");
		};

		HttpsURLConnection.setSSLSocketFactory.implementation = function(SSLSocketFactory) {
			quiet_send("HttpsURLConnection.setSSLSocketFactory invoked");
		};

		HttpsURLConnection.setHostnameVerifier.implementation = function(hostnameVerifier) {
			quiet_send("HttpsURLConnection.setHostnameVerifier invoked");
		};
	} catch (e) {
		quiet_send("HttpsURLConnection hooks failed: " + e.message);
	}

	/*** Xutils3.x hooks ***/
	var TrustHostnameVerifier;
	try {
		TrustHostnameVerifier = Java.registerClass({
			name: 'org.wooyun.TrustHostnameVerifier',
			implements: [HostnameVerifier],
			// [FIX] method → methods（少了个 s）
			methods: {
				verify: function(hostname, session) {
					return true;
				}
			}
		});
	} catch (e) {
		quiet_send("registerClass from hostnameVerifier >>>>>>>> " + e.message);
	}

	try {
		var RequestParams = Java.use('org.xutils.http.RequestParams');

		// [FIX] 显式 overload 锁定签名，避免版本间签名变化导致匹配错误；
		// 保存引用后通过 .call() 调原始实现，避免递归。
		var origSetSslSocketFactory = RequestParams.setSslSocketFactory
			.overload('javax.net.ssl.SSLSocketFactory');
		var origSetHostnameVerifier = RequestParams.setHostnameVerifier
			.overload('javax.net.ssl.HostnameVerifier');

		origSetSslSocketFactory.implementation = function(sslSocketFactory) {
			quiet_send("Xutils setSslSocketFactory hooked");
			if (EmptySSLFactory !== null) {
				origSetSslSocketFactory.call(this, EmptySSLFactory);
			} else {
				origSetSslSocketFactory.call(this, sslSocketFactory);
			}
		};

		origSetHostnameVerifier.implementation = function(hostnameVerifier) {
			quiet_send("Xutils setHostnameVerifier hooked");
			if (TrustHostnameVerifier) {
				origSetHostnameVerifier.call(this, TrustHostnameVerifier.$new());
			} else {
				origSetHostnameVerifier.call(this, hostnameVerifier);
			}
		};
	} catch (e) {
		quiet_send("Xutils hooks not Found");
	}

	/*** httpclientandroidlib Hooks ***/
	try {
		var AbstractVerifier = Java.use("ch.boye.httpclientandroidlib.conn.ssl.AbstractVerifier");
		// [FIX] verify 是 void 方法，去掉 return null
		AbstractVerifier.verify.overload('java.lang.String', '[Ljava.lang.String;', '[Ljava.lang.String;', 'boolean').implementation = function() {
			quiet_send("httpclientandroidlib Hooks");
		};
	} catch (e) {
		quiet_send("httpclientandroidlib Hooks not found");
	}

	/*** android 7.0+ network_security_config TrustManagerImpl hook ***/
	try {
		var TrustManagerImpl = Java.use("com.android.org.conscrypt.TrustManagerImpl");

		TrustManagerImpl.verifyChain.implementation = function(untrustedChain, trustAnchorChain, host, clientAuth, ocspData, tlsSctData) {
			quiet_send("TrustManagerImpl verifyChain called for: " + host);
			// 直接返回 untrustedChain 跳过验证
			// [FIX] 不做 try/catch fallback 到 this.verifyChain()，因为 this.verifyChain 已被改写，
			// 会无限递归。return untrustedChain 本身不会抛异常。
			return untrustedChain;
		};
	} catch (e) {
		quiet_send("TrustManagerImpl verifyChain not found (below 7.0?)");
	}

	/*** OpenSSLSocketImpl ***/
	try {
		var OpenSSLSocketImpl = Java.use('com.android.org.conscrypt.OpenSSLSocketImpl');
		OpenSSLSocketImpl.verifyCertificateChain.implementation = function(certRefs, authMethod) {
			quiet_send('OpenSSLSocketImpl.verifyCertificateChain bypassed');
			// void 方法，不 return
		};
		quiet_send('OpenSSLSocketImpl pinning');
	} catch (err) {
		quiet_send('OpenSSLSocketImpl pinner not found');
	}

	/*** Trustkit ***/
	try {
		var TrustkitVerifier = Java.use("com.datatheorem.android.trustkit.pinning.OkHostnameVerifier");
		TrustkitVerifier.verify.overload('java.lang.String', 'javax.net.ssl.SSLSession').implementation = function(str) {
			quiet_send('Trustkit.verify1: ' + str);
			return true;
		};
		TrustkitVerifier.verify.overload('java.lang.String', 'java.security.cert.X509Certificate').implementation = function(str) {
			quiet_send('Trustkit.verify2: ' + str);
			return true;
		};
		quiet_send('Trustkit pinning');
	} catch (err) {
		quiet_send('Trustkit pinner not found');
	}

	/*** Cronet ***/
	try {
		var netBuilder = Java.use("org.chromium.net.CronetEngine$Builder");

		netBuilder.enablePublicKeyPinningBypassForLocalTrustAnchors.implementation = function(arg) {
			quiet_send("Cronet: enablePublicKeyPinningBypassForLocalTrustAnchors = " + arg);
			var ret = netBuilder.enablePublicKeyPinningBypassForLocalTrustAnchors.call(this, true);
			return ret;
		};

		netBuilder.addPublicKeyPins.implementation = function(hostName, pinsSha256, includeSubdomains, expirationDate) {
			quiet_send("Cronet: addPublicKeyPins hostName = " + hostName);
			return this;
		};
	} catch (err) {
		quiet_send('Cronet pinner not found');
	}


	function hookSign() {
        var found = false;
        Java.enumerateClassLoaders({
            onMatch: function(loader) {
                try {
                    var factory = Java.ClassFactory.get(loader);
                    var InnerSignImpl = factory.use("mtopsdk.security.InnerSignImpl");
                    InnerSignImpl.getUnifiedSign.implementation = function() {
                        console.log("====== getUnifiedSign ======");

                        // 先打印 INPUT
                        try {
                            var baseMap = InnerSignImpl.convertInnerBaseStrMap(
                                arguments[2], arguments[0], true);
                            if (baseMap != null) {
                                console.log("INPUT: " + baseMap.get("INPUT"));
                            }
                        } catch(e) {
                            console.log("convertInnerBaseStrMap error: " + e);
                        }

                        // 再调原方法
                        var result = this.getUnifiedSign.apply(this, arguments);
                        if (result != null) {
                            console.log("x-sign: " + result.get("x-sign"));
                        }
                        console.log("============================");
                        return result;
                    };
                    found = true;
                    console.log("[+] getUnifiedSign hooked!");
                } catch(e) {}
            },
            onComplete: function() {}
        });
        if (!found) {
            console.log("[-] not found yet, retrying in 2s...");
            setTimeout(hookSign, 2000);
        }
    }
    
    setTimeout(hookSign, 5000);
	

});