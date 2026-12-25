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
define(['./workbox-5474e6ea'], (function (workbox) { 'use strict';

	self.skipWaiting();
	workbox.clientsClaim();
	workbox.registerRoute(({
	  url
	}) => url.pathname.startsWith("/api/") || url.pathname.endsWith(".pdf") || url.pathname.startsWith("/uploads/"), new workbox.NetworkOnly(), 'GET');
	workbox.registerRoute(({
	  url
	}) => /(?:firestore|identitytoolkit|securetoken|firebase|googleapis|razorpay|gstatic\.com\/firebasejs|chat\.googleapis)/i.test(url.hostname) && !url.hostname.includes("fonts.googleapis.com") && !url.hostname.includes("fonts.gstatic.com"), new workbox.NetworkOnly(), 'GET');
	workbox.registerRoute(({
	  request,
	  url
	}) => request.mode === "navigate" && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/uploads/") && !url.pathname.endsWith(".pdf"), new workbox.NetworkFirst({
	  "cacheName": "bawa-pages-v1",
	  "networkTimeoutSeconds": 4,
	  plugins: [new workbox.ExpirationPlugin({
	    maxEntries: 10,
	    maxAgeSeconds: 86400
	  }), new workbox.CacheableResponsePlugin({
	    statuses: [200]
	  }), {
	    handlerDidError: async () => {
	      return (await caches.match("/offline.html")) || Response.error();
	    }
	  }]
	}), 'GET');
	workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
	  "cacheName": "bawa-google-fonts-css",
	  plugins: [new workbox.ExpirationPlugin({
	    maxEntries: 10,
	    maxAgeSeconds: 31536000
	  }), new workbox.CacheableResponsePlugin({
	    statuses: [0, 200]
	  })]
	}), 'GET');
	workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
	  "cacheName": "bawa-google-fonts-files",
	  plugins: [new workbox.ExpirationPlugin({
	    maxEntries: 20,
	    maxAgeSeconds: 31536000
	  }), new workbox.CacheableResponsePlugin({
	    statuses: [0, 200]
	  })]
	}), 'GET');
	workbox.registerRoute(({
	  url,
	  request
	}) => request.destination === "image" && url.origin === self.location.origin && url.pathname.startsWith("/assets/") && !url.pathname.startsWith("/assets/aistudio/"), new workbox.StaleWhileRevalidate({
	  "cacheName": "bawa-static-images-v1",
	  plugins: [new workbox.ExpirationPlugin({
	    maxEntries: 40,
	    maxAgeSeconds: 1209600
	  }), new workbox.CacheableResponsePlugin({
	    statuses: [200]
	  })]
	}), 'GET');

}));
