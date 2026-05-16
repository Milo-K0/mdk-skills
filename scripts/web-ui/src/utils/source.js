export function shortSource(url) {
  if (!url) return "";
  // SSH: git@github.com:owner/repo.git → owner/repo
  let m = url.match(/git@[^:]+:(.+?)\.git$/);
  if (m) return m[1];
  // HTTPS: github.com/owner/repo → owner/repo
  m = url.match(/(?:github\.com\/)([^\/]+\/[^\/]+?)(?:\/|$)/);
  if (m) return m[1];
  // 已经是 owner/repo 格式
  return url;
}
