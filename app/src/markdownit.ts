import { hashCode, uniqueIdGen, escapeHtml } from './util.js';
import highlight from 'highlight.js';
import MarkdownIt from 'markdown-it';
import { full as MarkdownItEmoji } from 'markdown-it-emoji';
import MarkdownItFootnote from 'markdown-it-footnote';
import MarkdownItTaskLists from 'markdown-it-task-lists';
import MarkdownItTexmath from 'markdown-it-texmath';
import { markdownItFancyListPlugin as MarkdownItFancyLists } from 'markdown-it-fancy-lists';
import MarkdownItGitHubAlerts from 'markdown-it-github-alerts';
import katex from 'katex';
import yaml from 'js-yaml';

// Parse command line arguments
function parseArgs(args: string[]): Record<string, string | boolean> {
  const result: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const eqIndex = arg.indexOf('=');
      if (eqIndex !== -1) {
        result[arg.substring(2, eqIndex)] = arg.substring(eqIndex + 1);
      } else if (args[i + 1] && !args[i + 1].startsWith('--')) {
        result[arg.substring(2)] = args[i + 1];
        i++;
      } else {
        result[arg.substring(2)] = true;
      }
    }
  }
  return result;
}

const __args = parseArgs(process.argv.slice(2));

const md = new MarkdownIt('default', {
  html: true,
  typographer: true,
  linkify: true,
  langPrefix: 'language-',
  breaks: true, // Convert \n to <br> (from sazk07)
  highlight:
    __args['syntax'] &&
    ((code: string, language: string) => {
      if (language && highlight.getLanguage(language)) {
        try {
          return highlight.highlight(code, { language }).value;
        } catch {
          return code;
        }
      }
      return '';
    }),
})
  .use(MarkdownItEmoji)
  .use(MarkdownItFancyLists) // Enhanced list rendering (from sazk07)
  .use(MarkdownItFootnote)
  .use(MarkdownItTaskLists, { enabled: false, label: true })
  .use(MarkdownItTexmath, {
    engine: katex,
    delimiters: ['gitlab', 'dollars'],
    katexOptions: {
      macros: { '\\R': '\\mathbb{R}' },
      strict: false,
      throwOnError: false,
    },
  })
  .use(MarkdownItGitHubAlerts); // GitHub-style alerts (from sazk07)

// Custom link rendering - prevent navigation, handle anchor links
md.renderer.rules.link_open = (tokens, idx, options) => {
  const token = tokens[idx];
  const href = token.attrGet('href');

  if (href && href.startsWith('#')) {
    token.attrSet('onclick', `location.hash='${href}'`);
  }

  token.attrSet('href', 'javascript:return');

  return md.renderer.renderToken(tokens, idx, options);
};

// Generate IDs for headings
md.renderer.rules.heading_open = (tokens, idx, options) => {
  tokens[idx].attrSet(
    'id',
    tokens[idx + 1].content
      .trim()
      .split(' ')
      .filter((a: string) => a)
      .join('-')
      .replace(/[^a-z0-9-]/gi, '')
      .toLowerCase(),
  );

  return md.renderer.renderToken(tokens, idx, options);
};

// Wrap math blocks with line info
md.renderer.rules.math_block = (() => {
  const math_block = md.renderer.rules.math_block!;

  return (tokens: any, idx: number, options: any, env: any, self: any) => {
    return `
      <div
        data-line-begin="${tokens[idx].attrGet('data-line-begin')}"
      >
        ${math_block(tokens, idx, options, env, self)}
      </div>
    `;
  };
})();

md.renderer.rules.math_block_eqno = (() => {
  const math_block_eqno = md.renderer.rules.math_block_eqno!;

  return (tokens: any, idx: number, options: any, env: any, self: any) => {
    return `
      <div
        data-line-begin="${tokens[idx].attrGet('data-line-begin')}"
      >
        ${math_block_eqno(tokens, idx, options, env, self)}
      </div>
    `;
  };
})();

// Handle code fences, including Mermaid diagrams
md.renderer.rules.fence = (() => {
  const fence = md.renderer.rules.fence!;
  const mdEscapeHtml = md.utils.escapeHtml;
  
  // Updated regex to include 'graph' keyword (from sazk07)
  const regex = new RegExp(
    /^(?<frontmatter>---[\s\S]+---)?\s*(?<content>(?<charttype>flowchart|sequenceDiagram|gantt|classDiagram|stateDiagram|pie|journey|C4Context|erDiagram|requirementDiagram|gitGraph|graph)[\s\S]+)/,
  );

  return (tokens: any, idx: number, options: any, env: any, self: any) => {
    const token = tokens[idx];
    const content = token.content.trim();

    if (regex.test(content)) {
      const match = regex.exec(content);
      return `
        <div
          class="peek-mermaid-container"
          data-line-begin="${token.attrGet('data-line-begin')}"
        >
          <div
            id="graph-mermaid-${env.genId(hashCode(content))}"
            data-graph="mermaid"
            data-graph-definition="${mdEscapeHtml(match?.groups?.content || '')}"
          >
            <div class="peek-loader"></div>
          </div>
        </div>
      `;
    }

    return fence(tokens, idx, options, env, self);
  };
})();

/**
 * Render YAML frontmatter as a styled block (from LuisA92).
 */
function renderYamlFrontmatter(yamlContent: string): string {
  try {
    // Validate YAML is parseable
    yaml.load(yamlContent);
    return `<section class="yaml-metadata"><pre><code>${escapeHtml(yamlContent)}</code></pre></section>`;
  } catch (err) {
    console.error('YAML parsing error:', err);
    return '';
  }
}

/**
 * Render markdown to HTML.
 */
export function render(markdown: string): string {
  let metadataHTML = '';
  const frontmatterRegex = /^---\n([\s\S]*?)\n---/;

  // Extract and render YAML frontmatter (from LuisA92)
  const match = markdown.match(frontmatterRegex);
  if (match) {
    const yamlContent = match[1];
    metadataHTML = renderYamlFrontmatter(yamlContent);
    // Remove frontmatter from markdown before parsing
    markdown = markdown.slice(match[0].length).trimStart();
  }

  const tokens = md.parse(markdown, {});

  // Add line number info for synchronized scrolling
  tokens.forEach((token: any) => {
    if (token.map && token.level === 0) {
      token.attrSet('data-line-begin', String(token.map[0] + 1));
    }
  });

  const contentHTML = md.renderer.render(tokens, md.options, { genId: uniqueIdGen() });

  return metadataHTML + contentHTML;
}
