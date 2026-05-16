import { marked } from "marked";
import hljs from "highlight.js";

// marked 配置：代码高亮 + 外链安全（全局只配置一次）
marked.use({
  renderer: {
    code({ text, lang }) {
      const language = lang && hljs.getLanguage(lang) ? lang : "plaintext";
      let highlighted;
      try {
        highlighted = hljs.highlight(text, { language }).value;
      } catch {
        highlighted = hljs.highlightAuto(text).value;
      }
      return `<pre><button class="copy-btn" onclick="navigator.clipboard.writeText(this.parentNode.querySelector('code').textContent);this.textContent='已复制';setTimeout(()=>this.textContent='复制',1500)">复制</button><code class="hljs language-${language}">${highlighted}</code></pre>`;
    },
    link({ href, text }) {
      const isExternal = href && (href.startsWith("http://") || href.startsWith("https://"));
      const target = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
      return `<a href="${href}"${target}>${text}</a>`;
    },
  },
});

/** 去掉 YAML frontmatter（--- 包裹的元数据） */
function stripFrontmatter(text) {
  if (!text) return text;
  return text.replace(/^---[\s\S]*?---\s*/, "");
}

/** 渲染 markdown，返回 HTML */
export function renderMd(text) {
  if (!text) return "";
  const body = stripFrontmatter(text);
  if (!body.trim()) return "";
  try {
    return marked.parse(body);
  } catch {
    return body;
  }
}
