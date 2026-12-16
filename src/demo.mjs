// These synthetic logs go through the same scanner as real files.
export function example() {
  const cwd = '/demo/orbit',
    file = 'src/cart.ts',
    path = cwd + '/' + file
  const ts = (minute) => '2026-06-03T09:' + minute + ':00.000Z'
  const initial =
    [
      'export function total(cart: Item[]) {',
      '  const subtotal = cart.reduce(',
      '    (sum, item) => sum + item.price * item.qty,',
      '    0',
      '  )',
      '  return subtotal',
      '}',
    ].join('\n') + '\n'
  const line = '  return subtotal'
  const plus = '  const shipping = subtotal >= 50 ? 0 : 5\n  return subtotal + shipping'
  const saved = initial.replace(line, plus)
  const lost = 'export function total(cart: Item[]) {\n  return 0\n}\n'
  const codex = [
    { type: 'session_meta', payload: { cwd } },
    {
      type: 'response_item',
      timestamp: ts(12),
      payload: {
        type: 'custom_tool_call',
        name: 'apply_patch',
        call_id: 'p1',
        input:
          '*** Begin Patch\n*** Add File: ' +
          file +
          '\n' +
          initial
            .trimEnd()
            .split('\n')
            .map((s) => '+' + s)
            .join('\n') +
          '\n*** End Patch',
      },
    },
    {
      type: 'response_item',
      timestamp: ts(12),
      payload: { type: 'custom_tool_call_output', call_id: 'p1', output: 'Done!' },
    },
    {
      type: 'event_msg',
      timestamp: ts(15),
      payload: {
        type: 'item_completed',
        item: {
          type: 'FileChange',
          id: 'coupon',
          status: 'completed',
          changes: {
            [cwd + '/src/coupon.ts']: {
              type: 'delete',
              content: 'export const coupon = (price: number) => Math.max(0, price - 10)\n',
            },
          },
        },
      },
    },
    {
      type: 'response_item',
      timestamp: ts(17),
      payload: {
        type: 'custom_tool_call',
        name: 'apply_patch',
        call_id: 'p2',
        input:
          '*** Begin Patch\n*** Update File: ' +
          file +
          '\n@@\n-' +
          line +
          '\n+' +
          plus.replace('\n', '\n+') +
          '\n*** End Patch',
      },
    },
    {
      type: 'response_item',
      timestamp: ts(17),
      payload: { type: 'custom_tool_call_output', call_id: 'p2', output: 'Done!' },
    },
  ]
  const claude = [
    {
      type: 'assistant',
      timestamp: ts(23),
      cwd,
      message: {
        content: [{ type: 'tool_use', id: 'w1', name: 'Write', input: { file_path: path, content: lost } }],
      },
    },
    {
      type: 'user',
      timestamp: ts(23),
      cwd,
      message: { content: [{ type: 'tool_result', tool_use_id: 'w1' }] },
      toolUseResult: { filePath: path, originalFile: saved, content: lost },
    },
  ]
  const dsh = [
    { type: 'session', cwd },
    {
      type: 'tool/call',
      time: ts(14),
      data: {
        name: 'edit',
        callId: 'd',
        arguments: { file_path: 'src/tax.ts', old_string: 'return 5', new_string: 'return 0' },
      },
    },
    { type: 'tool/result', data: { message: { isError: false, toolCallId: 'd' } } },
  ]
  return [codex, claude, dsh].map((rows, i) => ({
    name: ['codex.jsonl', 'claude.jsonl', 'dsh.jsonl'][i],
    data: new TextEncoder().encode(rows.map((r) => JSON.stringify(r)).join('\n') + '\n'),
  }))
}
