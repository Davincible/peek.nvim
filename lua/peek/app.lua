local config = require('peek.config')

local chansend = vim.fn.chansend
local concat = table.concat
local tbl_map = vim.tbl_map

local module = {}

-- Get the plugin root directory (2 levels up from lua/peek/)
local script_path = debug.getinfo(1, 'S').source:sub(2)
local cwd = vim.fn.fnamemodify(script_path, ':h:h:h')
local cmd, channel

local function lentouint32(str)
  local len = string.len(str)
  local t = {}
  for i = 4, 1, -1 do
    t[i] = math.fmod(len, 256)
    len = math.floor((len - t[i]) / 256)
  end
  return string.char(unpack(t))
end

local function message(chunks)
  return concat(
    tbl_map(function(chunk)
      return lentouint32(chunk) .. chunk
    end, chunks)
  )
end

function module.setup()
  local sep = vim.loop.os_uname().sysname:match('Windows') and '\\' or '/'
  local app = config.get('app')
  -- Only JSON encode if it's a table (array of strings), not a simple string
  local app_arg = type(app) == 'table' and vim.json.encode(app) or tostring(app)
  local args = {
    '--logfile=' .. string.format('%s%speek.log', vim.fn.stdpath('log'), sep),
    '--theme=' .. config.get('theme'),
    '--app=' .. app_arg,
  }

  if config.get('syntax') then
    table.insert(args, '--syntax')
  end

  -- Use bun instead of deno
  cmd = vim.list_extend({
    'bun',
    'run',
    'run',
  }, args)
end

function module.init(on_exit)
  if channel then
    return
  end

  channel = vim.fn.jobstart(cmd, {
    cwd = cwd,
    stderr_buffered = true,
    on_stderr = function(_, err)
      vim.fn.jobstop(channel)
      local content = table.concat(err, '\n'):gsub('\27[[0-9;]*m', '')
      if content:len() > 0 then
        if content:match("assertion 'main_loops != NULL' failed") then
          return
        end
        -- Use vim.notify for better notification handling
        vim.notify(content, vim.log.levels.ERROR, { title = 'Peek' })
      end
    end,
    on_exit = function()
      vim.fn.chanclose(channel)
      channel = nil
      on_exit()
    end,
  })

  module.show = function(content)
    chansend(channel, message({ 'show', content }))
  end

  module.scroll = function(line)
    chansend(channel, message({ 'scroll', line }))
  end

  module.base = function(path)
    chansend(channel, message({ 'base', path }))
  end
end

module.stop = function()
  if channel then
    vim.fn.jobstop(channel)
  end
end

return module
