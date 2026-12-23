/** @jsxImportSource @opentui/solid */
import { Plugin, usePlugin } from '@opencode/plugin/tui'
import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from 'solid-js'

import { teamOf } from '../core/roles'
import type { NodeState } from '../core/roles'
import { elapsed, headline, speedOf } from '../core/snapshot'
import { treeOf } from '../core/tree'
import { describeWait } from '../core/words'
import type { GlanceSnapshot } from '../types'
import { snapshotOf } from './adapter'
import type { Message } from './adapter'

const PANEL = 'agent-glance.panel'
const SIDEBAR_ROOM = 36
// Between a helper finishing and the agent going on, a session rests briefly.
const SETTLE_MS = 700

const Glance = (props: { sessionID: string; room: number }) => {
  const context = usePlugin()
  const data = context.data
  const [now, setNow] = createSignal(Date.now())

  const live = createMemo((): GlanceSnapshot => {
    const family = data.session.family(props.sessionID)
    const count = (of: (id: string) => readonly unknown[] | undefined) =>
      family.reduce((n, id) => n + (of(id)?.length ?? 0), 0)
    return snapshotOf({
      messages: data.session.message.list(props.sessionID) as readonly Message[],
      isRunning: data.session.status(props.sessionID) === 'running',
      asks: {
        permissions: count(id => data.session.permission.list(id)),
        questions: count(id => data.session.form.list(id)),
      },
      childOf: id => {
        const child = data.session.get(id)
        return child && { isRunning: data.session.status(id) === 'running', outcome: child.outcome, model: child.model }
      },
      nameOf: model =>
        data.location.model.list()?.find(one => one.id === model.id && one.providerID === model.providerID)?.name,
    })
  })

  // Rest is shown once it has lasted; everything else at once.
  const [shown, setShown] = createSignal(live())
  createEffect(on(() => [props.sessionID, live()] as const, ([id, next], before) => {
    if (next.status !== 'idle' || before?.[0] !== id || shown().status === 'idle') return void setShown(next)
    const timer = setTimeout(() => setShown(next), SETTLE_MS)
    onCleanup(() => clearTimeout(timer))
  }))

  const timer = setInterval(() => shown().status !== 'idle' && setNow(Date.now()), 1000)
  onCleanup(() => clearInterval(timer))

  const theme = context.theme
  const tone = (state: NodeState) =>
    state === 'active' ? theme.text.feedback.info.base : state === 'problem' ? theme.text.feedback.warning.base : theme.text.base
  const facts = () => {
    const speed = speedOf(shown())
    return [shown().model, elapsed(shown(), now()), speed === null ? null : `${speed} tokens/s`]
      .filter(fact => fact !== null)
      .join(' · ')
  }

  return (
    <Show when={shown().startedAt !== null}>
      <box flexDirection="column">
        <text fg={shown().status === 'waiting' ? theme.text.feedback.warning.base : theme.text.base}>
          <b>{shown().status === 'idle' ? '' : '● '}{headline(shown())}</b>
        </text>
        <Show when={shown().status === 'waiting'}>
          <text fg={theme.text.base}>{describeWait(shown().waitingFor)}</text>
        </Show>
        <box flexDirection="column" marginTop={1} marginBottom={1}>
          <For each={treeOf(teamOf(shown()), props.room)}>
            {line => (
              <text>
                <span style={{ fg: theme.text.muted }}>{line.branch}</span>
                <span
                  style={{
                    fg: line.kind === 'who' || line.state === 'todo' ? theme.text.muted
                      : line.state === 'done' && line.kind === 'role' ? theme.text.feedback.success.base
                      : tone(line.state),
                    bold: line.kind === 'role' && line.state !== 'todo',
                  }}
                >
                  {line.mark}{line.text}
                </span>
              </text>
            )}
          </For>
        </box>
        <text fg={theme.text.muted}>{facts()}</text>
      </box>
    </Show>
  )
}

export default Plugin.define({
  id: 'agent-glance',
  setup(context) {
    context.ui.slot({
      prepend: 'sidebar.content',
      render: input => <Glance sessionID={input.sessionID} room={SIDEBAR_ROOM} />,
    })
    context.ui.slot({
      append: 'session.panel',
      render: panel => (
        <Show when={panel.name === PANEL}>
          <scrollbox flexGrow={1} padding={1}>
            <Glance sessionID={panel.sessionID} room={Math.max(22, panel.width - 4)} />
          </scrollbox>
        </Show>
      ),
    })
    context.keymap.layer(() => ({
      mode: 'global',
      commands: [
        {
          id: 'agent-glance.toggle',
          title: "Show or hide what's happening",
          group: 'Agent Glance',
          palette: true,
          slash: { name: 'glance' },
          run: () => {
            if (context.ui.panel.current()?.name === PANEL) context.ui.panel.close()
            else if (context.ui.panel.open(PANEL) === false) {
              context.ui.toast.show({ message: 'Open a session first, then type /glance.' })
            }
          },
        },
      ],
    }))
  },
})
