import type { MonadMcpMessage } from './monad-mcp-projection.ts';

import { entityAvatarUrl } from '@monad/protocol';
import { AgentAvatar, AgentIdentity, Avatar } from '@monad/ui/components/AgentAvatar';
import { MentionText } from '@monad/ui/components/MentionText';

import { AgentProviderBadge } from '../../../components/agent-provider-badge.tsx';
import { avatarForAgent } from '../../../experience/project-projection.ts';
import { useOptionalWorkplaceExperienceHost } from '../../../host-context.tsx';
import { MonadMcpAttachmentList } from './monad-mcp-attachment-card.tsx';

export function MonadMcpMessageList({
  agentFallback,
  emptyLabel,
  locale,
  messages,
  userFallback
}: {
  agentFallback: string;
  emptyLabel: string;
  locale: string;
  messages: readonly MonadMcpMessage[];
  userFallback: string;
}) {
  const resolveAgentIdentity = useOptionalWorkplaceExperienceHost()?.resolveAgentIdentity;
  if (messages.length === 0) return <span className="text-muted-foreground">{emptyLabel}</span>;
  return (
    <div
      className="divide-y divide-border/60"
      data-slot="monad-mcp-message-list"
    >
      {messages.map((message) => {
        const agent = message.role === 'assistant';
        const name = message.name ?? (message.role === 'user' ? userFallback : agentFallback);
        const identity = agent
          ? resolveAgentIdentity?.({ id: message.agentId, name: message.agentName ?? name })
          : undefined;
        const resolvedName = identity?.name ?? name;
        return (
          <article
            className="min-w-0 py-2 first:pt-0 last:pb-0"
            data-slot="monad-mcp-message"
            key={message.id}
          >
            <div className="flex min-w-0 items-center gap-2">
              {agent ? (
                <AgentAvatar
                  agent={{
                    av: identity?.av ?? avatarForAgent(resolvedName),
                    avatarUrl: identity?.avatarUrl ?? entityAvatarUrl(`mesh-agent:${resolvedName}`),
                    name: resolvedName
                  }}
                  size={24}
                />
              ) : (
                <Avatar
                  av={identity?.av ?? resolvedName.slice(0, 2).toUpperCase()}
                  avatarUrl={identity?.avatarUrl ?? entityAvatarUrl(`user:${resolvedName}`)}
                  bordered={false}
                  kind="human"
                  size={24}
                />
              )}
              <span
                className="flex min-w-0 shrink-0 items-center"
                data-slot="monad-mcp-message-header"
              >
                <AgentIdentity
                  badge={<AgentProviderBadge icon={identity?.providerIcon} />}
                  badgeGap={6}
                  className="max-w-40 font-medium text-foreground"
                  name={resolvedName}
                />
              </span>
              {message.text.trim() ? (
                <span
                  className="min-w-0 flex-1 text-muted-foreground"
                  data-slot="monad-mcp-message-body"
                >
                  <MentionText
                    className="block"
                    style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    text={message.text}
                  />
                </span>
              ) : null}
            </div>
            <div className="ml-8">
              <MonadMcpAttachmentList
                attachments={message.attachments}
                locale={locale}
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}
