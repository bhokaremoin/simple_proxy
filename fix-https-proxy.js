// Add this to your request.fetch function to properly handle HTTPS proxying

// FIXED VERSION for your request.fetch function:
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
  
  let httpModule;
  let requestOptions = { ...options };
  
  if (proxyConfig) {
    log.info(`Using proxy for request to ${hostname}`);
    log.debug(`Proxy URL: ${proxyConfig.protocol}//${proxyConfig.hostname}:${proxyConfig.port}`);
    
    if (protocol === 'https:') {
      // For HTTPS requests through HTTP proxy, we need to use http.request with special options
      const httpLib = await import('http');
      const httpsLib = await import('https');
      
      return new Promise((resolve, reject) => {
        // First, establish a CONNECT tunnel through the proxy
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
        }
        
        log.debug(`Establishing CONNECT tunnel to ${hostname}:${port || 443} via proxy`);
        
        const connectReq = httpLib.default.request(connectOptions);
        
        connectReq.on('connect', (res, socket, head) => {
          log.debug(`CONNECT tunnel established, status: ${res.statusCode}`);
          
          // Now make the HTTPS request through the tunnel
          const tlsOptions = {
            socket: socket,
            servername: hostname,
            ...requestOptions
          };
          
          const httpsReq = httpsLib.default.request({
            hostname: hostname,
            port: port || 443,
            path: pathname + (search || ''),
            method: requestOptions.method || 'GET',
            headers: requestOptions.headers || {},
            socket: socket,
            agent: false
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
          
          if (requestOptions.body) {
            httpsReq.write(requestOptions.body);
          }
          httpsReq.end();
        });
        
        connectReq.on('error', err => {
          log.error(`CONNECT tunnel failed:`, err.message);
          reject(err);
        });
        
        connectReq.end();
      });
      
    } else {
      // HTTP through HTTP proxy - simpler case
      httpModule = (await import('http')).default;
      
      // For HTTP, request the full URL through the proxy
      const fullUrl = url;
      requestOptions = {
        ...requestOptions,
        host: proxyConfig.hostname,
        port: proxyConfig.port,
        path: fullUrl,
        headers: requestOptions.headers || {}
      };
      
      if (proxyConfig.auth) {
        requestOptions.headers['Proxy-Authorization'] = 
          `Basic ${Buffer.from(proxyConfig.auth).toString('base64')}`;
      }
      
      log.debug(`Making HTTP request through proxy: ${fullUrl}`);
    }
  } else {
    // Direct connection without proxy
    log.debug('No proxy configuration - making direct connection');
    httpModule = protocol === 'https:' 
      ? (await import('https')).default 
      : (await import('http')).default;
    
    requestOptions = {
      ...requestOptions,
      hostname: hostname,
      port: port || (protocol === 'https:' ? 443 : 80),
      path: pathname + (search || '')
    };
  }
  
  // Standard request flow (for direct or HTTP proxy)
  if (!proxyConfig || protocol === 'http:') {
    return new Promise((resolve, reject) => {
      const req = httpModule.request(requestOptions);
      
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
      });
      
      req.on('error', err => {
        log.error(`Request failed:`, err.message);
        reject(err);
      });
      
      if (requestOptions.body) {
        req.write(requestOptions.body);
      }
      req.end();
    });
  }
};
