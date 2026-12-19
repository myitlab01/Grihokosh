/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "3e898ae8eed141bb1cdd433350d6144d"
  }, {
    "url": "pwa-512x512.png",
    "revision": "2639f968fec63f0127ad5e1de941e270"
  }, {
    "url": "pwa-192x192.png",
    "revision": "0bba0f0261de2e5554208fc7d854ff44"
  }, {
    "url": "index.html",
    "revision": "dbeeef24b7c4d5b9459665bee550c382"
  }, {
    "url": "icon.svg",
    "revision": "d790bf670d4e2233642a9aadd7578f92"
  }, {
    "url": "grihakosh-kotlin-android.zip",
    "revision": "f3c7d2a7bc14b43a20d2e569f18f9423"
  }, {
    "url": "grihakosh-editable-code.zip",
    "revision": "78f5a98e81ab35dccd1aea4fa0df2a17"
  }, {
    "url": "auth-callback.html",
    "revision": "fc92e8b1195350b1abd5d4aac299a5d2"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "395f74c0ff3671cc6033ab966c8cedec"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-Tjv_Gbs7.js",
    "revision": null
  }, {
    "url": "assets/index-DiYo4ViI.css",
    "revision": null
  }, {
    "url": "assets/index-Bql-DWlN.js",
    "revision": null
  }, {
    "url": "assets/aistudio/icon_512X512__4ec549e0.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "395f74c0ff3671cc6033ab966c8cedec"
  }, {
    "url": "pwa-192x192.png",
    "revision": "0bba0f0261de2e5554208fc7d854ff44"
  }, {
    "url": "pwa-512x512.png",
    "revision": "2639f968fec63f0127ad5e1de941e270"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "3e898ae8eed141bb1cdd433350d6144d"
  }, {
    "url": "assets/aistudio/icon_512X512__4ec549e0.png",
    "revision": "e2fcb890eb383932623d362ddf336373"
  }, {
    "url": "manifest.webmanifest",
    "revision": "f27ddf951704bad9491802793657b853"
  }], {
    "ignoreURLParametersMatching": [/^utm_/, /^fbclid$/, /^tab$/, /^action$/]
  });
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/__/, /\/[^/?]+\.[^/]+$/]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
