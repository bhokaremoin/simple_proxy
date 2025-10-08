import percy from './percy-info.js';

// Import logger for debugging - will be initialized during first use
let logger;

// Initialize logger function
async function initLogger() {
  if (!logger) {
    if (!process.env.__PERCY_BROWSERIFIED__) {
      try {
        const loggerModule = await import('@percy/logger');
        logger = loggerModule.default('sdk-utils:request');
      } catch (e) {
        // Fallback console logger if @percy/logger is not available
        logger = {
          debug: (...args) => console.debug('[sdk-utils:request]', ...args),
          info: (...args) => console.log('[sdk-utils:request]', ...args),
          warn: (...args) => console.warn('[sdk-utils:request]', ...args),
          error: (...args) => console.error('[sdk-utils:request]', ...args)
        };
      }
    } else {
      // Browser fallback logger
      logger = {
        debug: (...args) => console.debug('[sdk-utils:request]', ...args),
        info: (...args) => console.log('[sdk-utils:request]', ...args),
        warn: (...args) => console.warn('[sdk-utils:request]', ...args),
        error: (...args) => console.error('[sdk-utils:request]', ...args)
      };
    }
  }
  return logger;
}

// Proxy utilities (simplified from @percy/client)
let proxyUtils;

// Initialize proxy utilities for Node.js environment
if (!process.env.__PERCY_BROWSERIFIED__) {
  proxyUtils = {
    // Check if hostname matches no_proxy patterns
    async hostnameMatches(patterns, url) {
      const log = await initLogger();
      if (!patterns) {
        log.debug('No proxy bypass patterns found');
        return false;
      }
      
      let subject = new URL(url);
      log.debug(`Checking proxy bypass for URL: ${url}, hostname: ${subject.hostname}, port: ${subject.port}`);
      log.debug(`Proxy bypass patterns: ${patterns}`);
      
      patterns = typeof patterns === 'string' ? patterns.split(/[\s,]+/) : [].concat(patterns);

      for (let pattern of patterns) {
        if (pattern === '*') {
          log.debug('Wildcard pattern (*) matched - bypassing proxy');
          return true;
        }
        if (!pattern) continue;

        let { groups: rule } = pattern.match(/^(?<hostname>.+?)(?::(?<port>\d+))?$/) || { groups: {} };
        log.debug(`Testing pattern: ${pattern}, parsed rule:`, rule);
        
        if (!rule.hostname || (rule.port && rule.port !== subject.port)) {
          log.debug(`Pattern ${pattern} skipped - hostname missing or port mismatch`);
          continue;
        }

        rule.hostname = rule.hostname.replace(/^\*/, '');
        if (rule.hostname === subject.hostname ||
            (rule.hostname.startsWith('.') && subject.hostname.endsWith(rule.hostname))) {
          log.debug(`Pattern ${pattern} matched - bypassing proxy for ${url}`);
          return true;
        }
        log.debug(`Pattern ${pattern} did not match ${subject.hostname}`);
      }
      log.debug(`No bypass patterns matched for ${url} - will use proxy`);
      return false;
    },

    // Get proxy configuration for a URL
    async getProxyConfig(url) {
      const log = await initLogger();
      const urlObj = new URL(url);
      log.debug(`Getting proxy config for URL: ${url}`);
      log.debug(`Target protocol: ${urlObj.protocol}, hostname: ${urlObj.hostname}, port: ${urlObj.port}`);
      
      const httpsProxy = process.env.https_proxy || process.env.HTTPS_PROXY;
      const httpProxy = process.env.http_proxy || process.env.HTTP_PROXY;
      const proxyUrl = (urlObj.protocol === 'https:' && httpsProxy) || httpProxy;
      
      log.debug(`Environment proxy variables:`);
      log.debug(`  https_proxy: ${process.env.https_proxy || 'not set'}`);
      log.debug(`  HTTPS_PROXY: ${process.env.HTTPS_PROXY || 'not set'}`);
      log.debug(`  http_proxy: ${process.env.http_proxy || 'not set'}`);
      log.debug(`  HTTP_PROXY: ${process.env.HTTP_PROXY || 'not set'}`);
      log.debug(`Selected proxy URL: ${proxyUrl || 'none'}`);

      const noProxy = process.env.no_proxy || process.env.NO_PROXY;
      log.debug(`No proxy patterns: ${noProxy || 'none'}`);
      
      const shouldProxy = !!proxyUrl && !(await this.hostnameMatches(noProxy, url));
      log.debug(`Should use proxy: ${shouldProxy}`);

      if (shouldProxy && proxyUrl) {
        const cleanProxyUrl = proxyUrl.replace(/^["']|["']$/g, '');
        log.debug(`Cleaned proxy URL: ${cleanProxyUrl}`);
        
        const proxy = new URL(cleanProxyUrl);
        const config = {
          protocol: proxy.protocol,
          hostname: proxy.hostname,
          port: proxy.port || (proxy.protocol === 'https:' ? '443' : '80'),
          auth: proxy.username ? `${proxy.username}:${proxy.password || ''}` : null
        };
        
        log.debug('Proxy configuration:', {
          protocol: config.protocol,
          hostname: config.hostname,
          port: config.port,
          hasAuth: !!config.auth
        });
        
        return config;
      }
      
      log.debug('No proxy will be used for this request');
      return null;
    }
  };
}

// Helper to send a request to the local CLI API
export async function request(path, options = {}) {
  const log = await initLogger();
  let url = path.startsWith('http') ? path : `${percy.address}${path}`;
  
  log.debug(`Making request:`);
  log.debug(`  Original path: ${path}`);
  log.debug(`  Final URL: ${url}`);
  log.debug(`  Percy address: ${percy.address}`);
  log.debug(`  Request options:`, { 
    method: options.method || 'GET',
    timeout: options.timeout,
    hasBody: !!options.body,
    headers: options.headers ? Object.keys(options.headers) : 'none'
  });
  
  let response = await request.fetch(url, options);

  // maybe parse response body as json
  if (typeof response.body === 'string' &&
      response.headers['content-type'] === 'application/json') {
    try { response.body = JSON.parse(response.body); } catch (e) {}
  }

  // throw an error if status is not ok
  if (!(response.status >= 200 && response.status < 300)) {
    throw Object.assign(new Error(), {
      message: response.body.error ||
      /* istanbul ignore next: in tests, there's always an error message */
        `${response.status} ${response.statusText}`,
      response
    });
  }

  return response;
}

request.post = function post(url, json) {
  return request(url, {
    method: 'POST',
    body: JSON.stringify(json),
    timeout: 600000
  });
};

// environment specific implementation
if (process.env.__PERCY_BROWSERIFIED__) {
  // use window.fetch in browsers
  const winFetch = window.fetch;

  request.fetch = async function fetch(url, options) {
    let response = await winFetch(url, options);

    return {
      status: response.status,
      statusText: response.statusText,
      headers: Object.fromEntries(response.headers.entries()),
      body: await response.text()
    };
  };
} else {
  // use http.request in node
  request.fetch = async function fetch(url, options = {}) {
    const log = await initLogger();
    let { protocol, hostname, port, pathname, search } = new URL(url);
    
    log.debug(`Node.js fetch starting:`);
    log.debug(`  URL: ${url}`);
    log.debug(`  Protocol: ${protocol}`);
    log.debug(`  Hostname: ${hostname}`);
    log.debug(`  Port: ${port || 'default'}`);
    log.debug(`  Path: ${pathname}${search || ''}`);
    
    // Check for proxy configuration
    const proxyConfig = proxyUtils ? await proxyUtils.getProxyConfig(url) : null;
    
    // Handle HTTPS requests through HTTP proxy with CONNECT tunnel
    if (proxyConfig && protocol === 'https:') {
      log.info(`Using proxy for HTTPS request to ${hostname}`);
      log.debug(`Proxy: ${proxyConfig.protocol}//${proxyConfig.hostname}:${proxyConfig.port}`);
      
      const httpLib = await import('http');
      const httpsLib = await import('https');
      
      return new Promise((resolve, reject) => {
        // Step 1: Establish CONNECT tunnel through proxy
        const connectOptions = {
          host: proxyConfig.hostname,
          port: proxyConfig.port,
          method: 'CONNECT',
          path: `${hostname}:${port || 443}`,
          headers: {}
        };
        
        if (proxyConfig.auth) {
          connectOptions.headers['Proxy-Authorization'] = 
            `Basic ${Buffer.from(proxyConfig.auth).toString('base64')}`;
          log.debug('Added proxy authorization header');
        }
        
        log.debug(`Establishing CONNECT tunnel to ${hostname}:${port || 443} via proxy`);
        
        const proxyReq = httpLib.default.request(connectOptions);
        
        proxyReq.on('connect', (res, socket, head) => {
          log.debug(`CONNECT tunnel established, status: ${res.statusCode}`);
          
          // Step 2: Make HTTPS request through the tunnel
          const httpsReq = httpsLib.default.request({
            socket: socket,
            servername: hostname,
            method: options.method || 'GET',
            path: pathname + (search || ''),
            headers: options.headers || {}
          });
          
          httpsReq.on('response', response => {
            let body = '';
            response.on('data', chunk => {
              body += chunk.toString();
            });
            response.on('end', () => {
              log.debug(`HTTPS response completed through proxy`);
              resolve({
                status: response.statusCode,
                statusText: response.statusMessage,
                headers: response.headers,
                body
              });
            });
          });
          
          httpsReq.on('error', err => {
            log.error(`HTTPS request through proxy failed:`, err.message);
            reject(err);
          });
          
          if (options.body) {
            httpsReq.write(options.body);
            log.debug(`Request body sent: ${options.body.length} bytes`);
          }
          httpsReq.end();
        });
        
        proxyReq.on('error', err => {
          log.error(`CONNECT tunnel failed:`, err.message);
          reject(err);
        });
        
        proxyReq.end();
      });
    }
    
    // Handle HTTP requests through HTTP proxy
    if (proxyConfig && protocol === 'http:') {
      log.info(`Using proxy for HTTP request to ${hostname}`);
      const originalUrl = url;
      url = `${proxyConfig.protocol}//${proxyConfig.hostname}:${proxyConfig.port}`;
      options.path = originalUrl;
      
      if (proxyConfig.auth) {
        options.headers = options.headers || {};
        options.headers['Proxy-Authorization'] = 
          `Basic ${Buffer.from(proxyConfig.auth).toString('base64')}`;
        log.debug('Added proxy authorization header');
      }
      
      log.debug(`HTTP proxy setup - connecting to: ${url}, requesting path: ${originalUrl}`);
    }
    
    if (!proxyConfig) {
      log.debug('No proxy configuration found - direct connection');
    }

    // Standard request for HTTP (with or without proxy) or direct HTTPS
    let { default: http } = protocol === 'https:' 
      ? await import('https') 
      : await import('http');
    
    log.debug(`Using ${protocol === 'https:' ? 'HTTPS' : 'HTTP'} module for request`);

    return new Promise((resolve, reject) => {
      const req = http.request(url, options);
      
      log.debug(`HTTP request created, options:`, {
        url: typeof url === 'string' ? url : 'URL object'
      });
      
      req.on('response', response => {
        let body = '';

        response.on('data', chunk => {
          body += chunk.toString();
        });
        
        response.on('end', () => {
          resolve({
            status: response.statusCode,
            statusText: response.statusMessage,
            headers: response.headers,
            body
          });
        });
      })
      .on('error', err => {
        log.error(`Request failed:`, err.message);
        log.error(`Error details:`, {
          code: err.code,
          errno: err.errno,
          syscall: err.syscall,
          hostname: err.hostname,
          port: err.port
        });
        reject(err);
      })
      .end(options.body);
      
      if (options.body) {
        log.debug(`Request body sent: ${options.body.length} bytes`);
      }
    });
  };
}

export default request;
