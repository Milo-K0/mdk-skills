/**
 * 轻量级路由注册器
 * 支持精确路径和正则路径匹配两种模式
 * XiaoMa
 */
class Router {
  constructor() {
    this._routes = [];
  }

  /**
   * 注册精确路径路由（支持 :name 参数占位符）
   * /api/skills/:name/source → /^\/api\/skills\/([^/]+)\/source$/
   */
  _register(method, pattern, handler) {
    if (pattern.includes(":")) {
      const paramNames = [];
      const regexStr = pattern.replace(/:([^/]+)/g, (_, name) => {
        paramNames.push(name);
        return "([^/]+)";
      });
      this._routes.push({
        method,
        regex: new RegExp("^" + regexStr + "$"),
        paramNames,
        handler,
      });
    } else {
      this._routes.push({ method, path: pattern, handler });
    }
  }

  get(pattern, handler) { this._register("GET", pattern, handler); return this; }
  post(pattern, handler) { this._register("POST", pattern, handler); return this; }
  patch(pattern, handler) { this._register("PATCH", pattern, handler); return this; }
  delete(pattern, handler) { this._register("DELETE", pattern, handler); return this; }

  /**
   * 匹配路由并执行
   * @returns {boolean} 是否匹配到路由
   */
  async dispatch(method, pathname, req, res) {
    for (const route of this._routes) {
      if (route.method !== method) continue;

      if (route.path) {
        // 精确路径匹配
        if (route.path === pathname) {
          await route.handler(req, res);
          return true;
        }
      } else if (route.regex) {
        // 正则路径匹配（含参数）
        const match = pathname.match(route.regex);
        if (match) {
          const params = {};
          route.paramNames.forEach((name, i) => {
            params[name] = decodeURIComponent(match[i + 1]);
          });
          await route.handler(req, res, params);
          return true;
        }
      }
    }
    return false;
  }
}

module.exports = { Router };
