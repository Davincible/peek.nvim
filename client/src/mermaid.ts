import { getInjectConfig } from './util.js';

// Mermaid is loaded as a global from the HTML script tag
declare const mermaid: {
  initialize: (config: object) => void;
  render: (id: string, definition: string, container: Element) => Promise<{ svg: string }>;
};

function init(): void {
  const peek = getInjectConfig();

  mermaid.initialize({
    startOnLoad: false,
    theme: peek?.theme === 'light' ? 'neutral' : 'dark',
    flowchart: {
      htmlLabels: false,
    },
  });
}

async function render(id: string, definition: string, container: Element): Promise<string | undefined> {
  try {
    return (await mermaid.render(id, definition, container)).svg;
  } catch {
    // Silently fail for invalid mermaid diagrams
  }
}

export default { init, render };
