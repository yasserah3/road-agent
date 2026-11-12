export async function sceneRequest(url, options, fetcher = fetch) {
 const response = await fetcher(url, options);
 let data;
 try { data = await response.json(); } catch { data = null; }
 if (!response.ok) {
  if (response.status === 405 || (response.status === 404 && url === '/api/imported-scenes')) {
   const address = globalThis.location?.host ? ' at ' + globalThis.location.host : '';
   throw new Error('The running server' + address + ' has not loaded the imported-scene tools. Restart that Road Texture Agent server, then reload this page. Your workspace will be kept.');
  }
  const detail = typeof data?.detail === 'string' ? data.detail : 'The scene operation failed (HTTP ' + response.status + ').';
  throw new Error(detail);
 }
 if (!data) throw new Error('The scene server returned an invalid response. Reload this page and check the server connection.');
 return data;
}
