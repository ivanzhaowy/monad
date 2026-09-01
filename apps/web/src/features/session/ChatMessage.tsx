import type { ChannelIcon, CommandItem, MessageOrigin } from '@monad/protocol';
import type { ChannelOriginDetail } from '@monad/ui';
import type { MessageAttachmentView } from './message-attachment-view';

import {
  AlertCircleIcon,
  ArrowUp01Icon,
  Cancel01Icon,
  CheckIcon,
  ComputerTerminal01Icon,
  Copy01Icon,
  GitBranchIcon,
  MessageCircleReplyIcon,
  RotateLeft01Icon
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Button,
  ChannelOriginBadge,
  ComposerAttachmentStrip,
  MessageAction,
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
  Textarea,
  WorkspaceMessageRow
} from '@monad/ui';
import { AgentAvatar, AgentIdentity, Avatar, TagChip, uiFontFamily } from '@monad/ui/components/AgentAvatar';
import { memo, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import { useLocale, useT } from '#/components/I18nProvider';
import { MessageBody } from './MessageBody';
import { MessageReplyPreview } from './MessageReplyPreview';
import { formatMessageTimestamp } from './message-time';
import { nextReasoningFollowState } from './reasoning-follow';

export interface Msg {
  attachments?: MessageAttachmentView[];
  id: string;
  role: 'user' | 'assistant';
  text: string;
  reasoning?: string;
  pending?: boolean;
  label?: string;
  error?: boolean;
  seq?: string;
  /** Ingress provenance of the write that carried this message (absent on legacy rows). */
  origin?: MessageOrigin;
  serverEchoOrdinal?: number;
  replyToMessageId?: string;
  replyable?: boolean;
  retrySend?: () => void;
  /** This assistant segment is still streaming — render a live cursor. */
  streaming?: boolean;
  type?: string;
  data?: unknown;
}

/** Where a user message came from — rendered as the source channel's mark with a hover popover. */
export interface MessageSentFrom {
  label: string;
  icon?: ChannelIcon;
  details: ChannelOriginDetail[];
}

export function isAttachmentOnlyUserMessage(message: Pick<Msg, 'attachments' | 'role' | 'text'>): boolean {
  return message.role === 'user' && !message.text.trim() && Boolean(message.attachments?.length);
}

function MessageAttachments({ attachments }: { attachments: readonly MessageAttachmentView[] }) {
  const t = useT();
  return (
    <ComposerAttachmentStrip
      attachments={attachments.map((attachment) => ({
        contentType: attachment.mime,
        id: attachment.id,
        imageSrc: attachment.imageSrc,
        name: attachment.name,
        size: attachment.bytes
      }))}
      labels={{
        attachments: t('web.chat.attachments'),
        open: (name) => t('web.chat.openAttachment', { name })
      }}
    />
  );
}

const REASONING_SCROLL_KEYS = new Set(['ArrowDown', 'ArrowUp', 'End', 'Home', 'PageDown', 'PageUp', ' ']);

const ReasoningBubble = memo(function ReasoningBubble({ text, streaming }: { text: string; streaming: boolean }) {
  const t = useT();
  const contentRef = useRef<HTMLDivElement>(null);
  const followingRef = useRef(true);
  const programmaticScrollRef = useRef(false);

  const stopFollowing = useCallback(() => {
    followingRef.current = nextReasoningFollowState(followingRef.current, 'user-scroll');
  }, []);

  useEffect(() => {
    if (!text || !streaming || !followingRef.current || !contentRef.current) return;
    const content = contentRef.current;
    programmaticScrollRef.current = true;
    content.scrollTop = content.scrollHeight;
    const frame = requestAnimationFrame(() => {
      programmaticScrollRef.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [streaming, text]);

  return (
    <Reasoning
      className="mb-0 w-full"
      defaultOpen={false}
      isStreaming={streaming}
    >
      <ReasoningTrigger
        className="min-h-7 w-fit max-w-full justify-start gap-2 p-0.5 font-ui text-[0.95rem] leading-6"
        iconClassName="size-4 shrink-0"
        labels={{
          thinking: t('web.reasoning.thinking'),
          thoughtFew: t('web.reasoning.thoughtFew'),
          thoughtSeconds: (seconds) => t('web.reasoning.thoughtSeconds', { count: seconds })
        }}
      />
      <ReasoningContent
        className="max-h-48 overflow-y-auto overscroll-contain"
        onKeyDown={(event) => {
          if (REASONING_SCROLL_KEYS.has(event.key)) stopFollowing();
        }}
        onScroll={() => {
          if (!programmaticScrollRef.current) stopFollowing();
        }}
        onTouchMove={stopFollowing}
        onWheel={stopFollowing}
        ref={contentRef}
        tabIndex={0}
      >
        {text}
      </ReasoningContent>
    </Reasoning>
  );
});

export function shouldRenderDirectiveAsMarkdown({
  data,
  role,
  type
}: {
  data: unknown;
  role: Msg['role'];
  type?: string;
}): boolean {
  return (
    type === 'directive' &&
    role === 'assistant' &&
    typeof data === 'object' &&
    data !== null &&
    'effect' in data &&
    typeof data.effect === 'object' &&
    data.effect !== null &&
    'type' in data.effect &&
    data.effect.type === 'help'
  );
}

type RewindEditorState = {
  draft: string;
  mode: 'idle' | 'editing' | 'submitting';
};

type RewindEditorEvent =
  | { type: 'open'; text: string }
  | { type: 'change'; text: string }
  | { type: 'cancel' | 'failed' | 'submit' | 'succeeded' };

export function rewindEditorReducer(state: RewindEditorState, event: RewindEditorEvent): RewindEditorState {
  switch (event.type) {
    case 'open':
      return { draft: event.text, mode: 'editing' };
    case 'change':
      return { ...state, draft: event.text };
    case 'cancel':
    case 'succeeded':
      return { ...state, mode: 'idle' };
    case 'submit':
      return state.draft.trim() ? { ...state, mode: 'submitting' } : state;
    case 'failed':
      return { ...state, mode: 'editing' };
  }
}

export const Message = memo(function Message({
  msg,
  assistantLabel,
  onBranch,
  onOpenReplyTarget,
  onReply,
  replyTarget,
  onRestore,
  commands,
  onSkillPreview,
  sentFrom
}: {
  msg: Msg;
  commands?: CommandItem[];
  assistantLabel: string;
  onBranch?: (messageId: string) => void;
  onOpenReplyTarget?: () => void;
  onReply?: (message: Msg) => void;
  replyTarget?: (Msg & { label?: string }) | null;
  onRestore?: (messageId: string, text: string) => Promise<boolean>;
  onSkillPreview?: (id: string) => void;
  sentFrom?: MessageSentFrom;
}) {
  const t = useT();
  const locale = useLocale();
  const isUser = msg.role === 'user';
  // Constant for the message's lifetime; recomputing per streamed token would re-parse the same ISO
  // string on every frame of the active message.
  const timeLabel = useMemo(() => formatMessageTimestamp(msg.seq, locale), [locale, msg.seq]);
  const label = msg.label ?? assistantLabel;
  const [copied, setCopied] = useState(false);
  const [rewindEditor, dispatchRewindEditor] = useReducer(rewindEditorReducer, { draft: '', mode: 'idle' });
  const rendersMarkdownDirective = shouldRenderDirectiveAsMarkdown({
    data: msg.data,
    role: msg.role,
    type: msg.type
  });

  const copy = () => {
    void navigator.clipboard?.writeText(msg.text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    });
  };

  // Branch/restore target persisted messages, so offer them only on settled (non-streaming) ones.
  const canEdit = !msg.pending && !msg.streaming && !msg.error && msg.type !== 'directive';
  const canReply = Boolean(msg.replyable && canEdit && onReply);
  const isEditing = rewindEditor.mode !== 'idle';
  const isSubmitting = rewindEditor.mode === 'submitting';

  const submitRewind = async () => {
    const text = rewindEditor.draft.trim();
    if (!onRestore || rewindEditor.mode !== 'editing' || !text) return;
    dispatchRewindEditor({ type: 'submit' });
    const succeeded = await onRestore(msg.id, text).catch(() => false);
    dispatchRewindEditor({ type: succeeded ? 'succeeded' : 'failed' });
  };

  if (msg.type === 'directive' && !rendersMarkdownDirective) {
    return (
      <div className="flex items-center gap-3 self-stretch py-1 text-[10px] text-muted-foreground/50">
        <span className="h-px flex-1 bg-border/40" />
        <span className="label-ui flex items-center gap-1">
          <HugeiconsIcon
            className="size-2.5"
            icon={ComputerTerminal01Icon}
          />
          {msg.text}
        </span>
        <span className="h-px flex-1 bg-border/40" />
      </div>
    );
  }

  const messageBody = isEditing ? (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submitRewind();
      }}
    >
      <Textarea
        aria-label={t('web.chat.rewindEdit')}
        autoFocus
        className="min-h-24 resize-y bg-background text-sm leading-6"
        disabled={isSubmitting}
        onChange={(event) => dispatchRewindEditor({ type: 'change', text: event.target.value })}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          void submitRewind();
        }}
        value={rewindEditor.draft}
      />
      <div className="flex justify-end gap-2">
        <Button
          disabled={isSubmitting}
          onClick={() => dispatchRewindEditor({ type: 'cancel' })}
          size="sm"
          type="button"
          variant="ghost"
        >
          <HugeiconsIcon icon={Cancel01Icon} />
          {t('web.common.cancel')}
        </Button>
        <Button
          disabled={isSubmitting || !rewindEditor.draft.trim()}
          size="sm"
          type="submit"
        >
          <HugeiconsIcon icon={ArrowUp01Icon} />
          {t('web.chat.send')}
        </Button>
      </div>
    </form>
  ) : msg.error ? (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-destructive/10 text-destructive">
        <HugeiconsIcon
          className="size-4"
          icon={AlertCircleIcon}
        />
      </span>
      <MessageBody
        commands={commands}
        data={msg.data}
        isUser={isUser}
        onSkillPreview={onSkillPreview}
        text={msg.text}
        type={msg.type}
      />
    </div>
  ) : msg.type && msg.type !== 'text' && msg.type !== 'markdown' ? (
    <MessageBody
      commands={commands}
      data={msg.data}
      isUser={isUser}
      onSkillPreview={onSkillPreview}
      text={msg.text}
      type={msg.type}
    />
  ) : isUser ? (
    <MessageBody
      commands={commands}
      data={msg.data}
      isUser
      onSkillPreview={onSkillPreview}
      text={msg.text}
      type={msg.type}
    />
  ) : msg.reasoning ? (
    <>
      <ReasoningBubble
        streaming={Boolean(msg.streaming)}
        text={msg.reasoning}
      />
      <MessageBody
        commands={commands}
        isUser={false}
        onSkillPreview={onSkillPreview}
        text={msg.text}
        type={msg.type}
      />
    </>
  ) : msg.pending && !msg.text ? (
    <span
      aria-live="polite"
      className="text-muted-foreground text-sm"
    >
      {t('web.reasoning.thinking')}
    </span>
  ) : (
    <MessageBody
      commands={commands}
      data={msg.data}
      isUser={isUser}
      onSkillPreview={onSkillPreview}
      text={msg.text}
      type={msg.type}
    />
  );
  const footerActions =
    !msg.pending && (msg.text || msg.attachments?.length) && !isEditing ? (
      <>
        <MessageAction
          className="size-6 opacity-0 transition-none focus-visible:opacity-100 group-hover:opacity-100 [@media_(hover:none),(pointer:coarse)]:opacity-100"
          onClick={copy}
          tooltip={t('web.chat.copyMsg')}
        >
          <HugeiconsIcon
            className="size-3.5"
            icon={copied ? CheckIcon : Copy01Icon}
          />
        </MessageAction>
        {msg.error && msg.retrySend ? (
          <MessageAction
            className="size-6 opacity-0 transition-none focus-visible:opacity-100 group-hover:opacity-100 [@media_(hover:none),(pointer:coarse)]:opacity-100"
            onClick={msg.retrySend}
            tooltip={t('web.chat.retry')}
          >
            <HugeiconsIcon
              className="size-3.5"
              icon={RotateLeft01Icon}
            />
          </MessageAction>
        ) : null}
        {isUser && canEdit && onBranch ? (
          <MessageAction
            className="size-6 opacity-0 transition-none focus-visible:opacity-100 group-hover:opacity-100 [@media_(hover:none),(pointer:coarse)]:opacity-100"
            onClick={() => onBranch(msg.id)}
            tooltip={t('web.chat.branchHere')}
          >
            <HugeiconsIcon
              className="size-3.5"
              icon={GitBranchIcon}
            />
          </MessageAction>
        ) : null}
        {isUser && canEdit && onRestore ? (
          <MessageAction
            className="size-6 opacity-0 transition-none focus-visible:opacity-100 group-hover:opacity-100 [@media_(hover:none),(pointer:coarse)]:opacity-100"
            onClick={() => dispatchRewindEditor({ type: 'open', text: msg.text })}
            tooltip={t('web.chat.restoreHere')}
          >
            <HugeiconsIcon
              className="size-3.5"
              icon={RotateLeft01Icon}
            />
          </MessageAction>
        ) : null}
      </>
    ) : null;

  const authorName = isUser ? t('web.chat.you') : label;
  const footer =
    canReply || footerActions || sentFrom || timeLabel ? (
      <>
        {isUser && timeLabel ? (
          <span className="font-ui text-[10px] text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media_(hover:none),(pointer:coarse)]:opacity-100">
            {timeLabel}
          </span>
        ) : null}
        {canReply ? (
          <MessageAction
            aria-label={t('web.chat.reply')}
            className="h-6 gap-1 px-1.5 text-[11px] opacity-0 transition-none focus-visible:opacity-100 group-hover:opacity-100 [@media_(hover:none),(pointer:coarse)]:opacity-100"
            onClick={() => onReply?.(msg)}
            tooltip={t('web.chat.reply')}
          >
            <HugeiconsIcon
              className="size-3.5"
              icon={MessageCircleReplyIcon}
            />
            {t('web.chat.reply')}
          </MessageAction>
        ) : null}
        {footerActions}
        {sentFrom ? (
          <ChannelOriginBadge
            ariaLabel={`${t('web.chat.sentFrom')} ${sentFrom.label}`}
            className="opacity-0 transition-none focus-visible:opacity-100 group-hover:opacity-100 [@media_(hover:none),(pointer:coarse)]:opacity-100"
            details={sentFrom.details}
            icon={sentFrom.icon}
            name={sentFrom.label}
          />
        ) : null}
        {!isUser && timeLabel ? (
          <span className="font-ui text-[10px] text-muted-foreground opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media_(hover:none),(pointer:coarse)]:opacity-100">
            {timeLabel}
          </span>
        ) : null}
      </>
    ) : undefined;

  return (
    <WorkspaceMessageRow
      align={isUser ? 'end' : 'start'}
      attachments={msg.attachments?.length ? <MessageAttachments attachments={msg.attachments} /> : undefined}
      avatar={
        isUser ? (
          <Avatar
            av={authorName.slice(0, 2).toUpperCase()}
            kind="human"
            size={34}
          />
        ) : (
          <AgentAvatar
            agent={{ av: authorName.slice(0, 2).toUpperCase(), name: authorName }}
            size={34}
          />
        )
      }
      body={
        <>
          {replyTarget !== undefined ? (
            <MessageReplyPreview
              commands={commands}
              onOpen={() => onOpenReplyTarget?.()}
              target={
                replyTarget
                  ? {
                      ...replyTarget,
                      label: replyTarget.label ?? (replyTarget.role === 'user' ? t('web.chat.you') : assistantLabel)
                    }
                  : null
              }
              unavailableLabel={t('web.chat.replyUnavailable')}
            />
          ) : null}
          {messageBody}
        </>
      }
      bodyClassName={msg.error ? 'border border-destructive/25 bg-destructive/6 text-foreground' : 'text-sm'}
      footer={footer}
      header={
        <div className={`mb-0.5 flex min-w-0 items-center gap-2 ${isUser ? 'flex-row-reverse' : ''}`}>
          <AgentIdentity
            badge={isUser ? undefined : <TagChip tag="AI" />}
            name={authorName}
            nameStyle={{ fontFamily: uiFontFamily, fontSize: 14, fontWeight: 600 }}
          />
        </div>
      }
      retryAction={
        msg.error && isUser && msg.retrySend ? (
          <button
            aria-label={t('web.chat.retry')}
            className="mr-2 flex size-[22px] shrink-0 items-center justify-center rounded-full bg-destructive font-bold text-destructive-foreground text-xs"
            onClick={msg.retrySend}
            title={t('web.chat.retry')}
            type="button"
          >
            !
          </button>
        ) : undefined
      }
      sending={Boolean(msg.pending)}
      tone={isUser ? 'human' : 'agent'}
    />
  );
});
