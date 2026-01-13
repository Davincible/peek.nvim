# peek.nvim (Bun Edition)

*Markdown preview plugin for [Neovim](https://github.com/neovim/neovim)*

![preview](media/peek.jpg)

> **Note**: This is an enhanced fork using [Bun](https://bun.sh) instead of Deno, with additional markdown features and improved styling.

### Features

- Live update
- Synchronized scrolling
- GitHub-style look with improved dark theme
- [TeX](https://github.com/KaTeX/KaTeX) math support
- [Mermaid](https://github.com/mermaid-js/mermaid) diagrams (v11)
- **GitHub-style alerts** (Note, Tip, Important, Warning, Caution)
- **Fancy lists** with enhanced rendering
- **YAML frontmatter** display
- Native webview on macOS via [webview-bun](https://www.npmjs.com/package/webview-bun)

### Requirements

- [Bun](https://bun.sh) - Fast JavaScript runtime

```bash
# Install Bun (macOS/Linux)
curl -fsSL https://bun.sh/install | bash

# Or via Homebrew
brew install oven-sh/bun/bun

# Or via Nix
nix-env -iA nixpkgs.bun
```

### Installation

##### lazy.nvim

```lua
{
    "Davincible/peek.nvim",
    branch = "bun-enhanced",
    event = { "VeryLazy" },
    build = "bun install && bun run build",
    config = function()
        require("peek").setup()
        vim.api.nvim_create_user_command("PeekOpen", require("peek").open, {})
        vim.api.nvim_create_user_command("PeekClose", require("peek").close, {})
    end,
},
```

##### Local development (from dotfiles)

```lua
{
    dir = "~/Launchpad/nvim/peek.nvim",
    event = { "VeryLazy" },
    build = "bun install && bun run build",
    config = function()
        require("peek").setup()
        vim.api.nvim_create_user_command("PeekOpen", require("peek").open, {})
        vim.api.nvim_create_user_command("PeekClose", require("peek").close, {})
    end,
},
```

### Configuration

```lua
-- default config:
require('peek').setup({
  auto_load = true,         -- whether to automatically load preview when
                            -- entering another markdown buffer
  close_on_bdelete = true,  -- close preview window on buffer delete

  syntax = true,            -- enable syntax highlighting, affects performance

  theme = 'dark',           -- 'dark' or 'light'

  update_on_change = true,

  app = 'webview',          -- 'webview', 'browser', string or a table of strings
                            -- explained below

  filetype = { 'markdown' },-- list of filetypes to recognize as markdown

  -- relevant if update_on_change is true
  throttle_at = 200000,     -- start throttling when file exceeds this
                            -- amount of bytes in size
  throttle_time = 'auto',   -- minimum amount of time in milliseconds
                            -- that has to pass before starting new render
})
```

### `app` option

Preview opens in a native webview window by default (using [webview-bun](https://github.com/nicholaschiasson/webview-bun) which wraps the native macOS WKWebView).

You can set this option to `'browser'` (will use your default browser as previewer) or
specify browser along with arguments:

`app = 'chromium'`

`app = { 'chromium', '--new-window' }`

[Chromium based browser](https://en.wikipedia.org/wiki/Chromium_(web_browser)#Browsers_based_on_Chromium) is recommended.

### Usage

| method ||
|-|-|
| open    | Open preview window                                 |
| close   | Close preview window                                |
| is_open | Returns `true` if preview window is currently open  |

Example command setup:

```lua
vim.api.nvim_create_user_command('PeekOpen', require('peek').open, {})
vim.api.nvim_create_user_command('PeekClose', require('peek').close, {})
```

The following keybinds are active when preview window is focused:

| key ||
|-|-|
| k | scroll up               |
| j | scroll down             |
| u | scroll up half a page   |
| d | scroll down half a page |
| g | scroll to top           |
| G | scroll to bottom        |

### Markdown Features

#### GitHub Alerts

Use GitHub-style callout blocks:

```markdown
> [!NOTE]
> Useful information that users should know.

> [!TIP]
> Helpful advice for doing things better.

> [!IMPORTANT]
> Key information users need to know.

> [!WARNING]
> Urgent info that needs immediate attention.

> [!CAUTION]
> Advises about risks or negative outcomes.
```

#### YAML Frontmatter

YAML frontmatter is displayed as a styled block at the top of the preview:

```markdown
---
title: My Document
author: John Doe
date: 2024-01-01
---

# Content starts here
```

#### Mermaid Diagrams

Supports all Mermaid diagram types including `graph` keyword:

````markdown
```mermaid
graph TD
    A[Start] --> B{Is it?}
    B -->|Yes| C[OK]
    B -->|No| D[End]
```
````

### Preview window

Use your window manager to set preview window properties. Window title is `Peek preview`.

**macOS with AeroSpace:**

```toml
[[on-window-detected]]
if.app-id = 'com.apple.WebKit.GPU'
run = 'move-node-to-workspace 2'
```

**i3wm examples:**

```
# do not focus preview window on open
no_focus [title="^Peek preview$"]
```

### Changes from Original

This fork includes enhancements from multiple contributors:

- **Runtime**: Deno -> Bun (faster startup, npm ecosystem)
- **Webview**: webview_deno -> webview-bun (native macOS WKWebView)
- **From [sazk07](https://github.com/sazk07/peek.nvim)**:
  - vim.validate fix for Neovim 0.11+
  - markdown-it-github-alerts plugin
  - markdown-it-fancy-lists plugin
  - Mermaid v11 support
  - Updated dependencies
- **From [LuisA92](https://github.com/LuisA92/peek.nvim)**:
  - YAML frontmatter rendering
  - Improved dark theme CSS
  - Better code block styling

### Credits

- Original: [toppair/peek.nvim](https://github.com/toppair/peek.nvim)
- Enhancements: [sazk07](https://github.com/sazk07/peek.nvim), [LuisA92](https://github.com/LuisA92/peek.nvim), [TakiMoysha](https://github.com/TakiMoysha/peek.nvim)
