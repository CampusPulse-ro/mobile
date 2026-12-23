import { useRouter } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { Banner } from '@/components/Banner'
import { Button } from '@/components/Button'
import { Chip } from '@/components/Chip'
import { Icon } from '@/components/Icon'
import { List, ListItem } from '@/components/List'
import { PersonMark } from '@/components/PersonMark'
import { SavedNotice } from '@/components/SavedNotice'
import { Skeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { TextField } from '@/components/TextField'
import { Waiting } from '@/components/Waiting'
import { useFileLinks } from '@/files/links'
import { color, radius, space, type } from '@/theme'

import { useAgo } from './ago'
import { useDiscussions, useForum, type DiscussionSummary, type Forum } from './api'

/** Letters only, no diacritics, lower case: "Măsurări" finds "masurari". */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * A forum on its activity screen (the web's `ForumView`; `courses-ux/07` §7.1): what kind it is and
 * what it asks (a due date, how many posts, Q&A, only teachers post), New discussion when Campus
 * Virtual allows one, and the discussions (pinned first, then by the latest post; "N new"; Show
 * more), with a search over what is loaded. A discussion opens as a screen of its own.
 */
export function ForumView({ cmid, enabled, now }: { cmid: number; enabled: boolean; now: number }) {
  const { t } = useTranslation()
  const router = useRouter()
  const forum = useForum(cmid, { enabled })
  const pages = useDiscussions(cmid, { enabled })
  const [query, setQuery] = useState('')
  const discussions = (pages.data?.pages ?? []).flatMap((page) => page.discussions)
  const q = plain(query.trim())
  const shown = q
    ? discussions.filter((d) => plain(`${d.name} ${d.authorName}`).includes(q))
    : discussions

  const retry = (what: 'forum' | 'pages') => (
    <Button
      label={t('activity.retry')}
      variant="text"
      onPress={() => void (what === 'forum' ? forum.refetch() : pages.refetch())}
    />
  )
  if (!forum.data)
    return forum.isError ? (
      <Banner tone="error" title={t('activity.loadFailed')} action={retry('forum')}>
        {t('activity.loadFailedAbout')}
      </Banner>
    ) : enabled ? (
      <Rows label={t('forum.loading')} />
    ) : null

  return (
    <View style={styles.view}>
      <Rules forum={forum.data} />
      {forum.data.canStartDiscussion ? (
        <Button
          label={t('forum.newDiscussion')}
          icon="add"
          size="lg"
          onPress={() =>
            router.push({ pathname: '/forum/[cmid]/new', params: { cmid: String(cmid) } })
          }
        />
      ) : null}
      <SavedNotice query={pages} />
      {pages.isError && !pages.data ? (
        <Banner tone="error" action={retry('pages')}>
          {t('activity.loadFailed')}
        </Banner>
      ) : null}
      {discussions.length > 5 ? (
        <TextField
          label={t('forum.search')}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          autoCorrect={false}
        />
      ) : null}
      {pages.isPending ? (
        <Rows label={t('forum.loadingDiscussions')} />
      ) : !pages.data ? null : shown.length === 0 ? (
        <Text style={[type.bodyL, styles.muted]}>
          {q ? t('forum.noMatch', { q: query.trim() }) : t('forum.empty')}
        </Text>
      ) : (
        <DiscussionList discussions={shown} now={now} />
      )}
      {pages.hasNextPage && !q ? (
        <Button
          label={t('forum.showMore')}
          variant="text"
          loading={pages.isFetchingNextPage}
          onPress={() => void pages.fetchNextPage()}
        />
      ) : null}
    </View>
  )
}

/** What the forum asks of the student, and what they can't do there now (its dates are the activity's). */
function Rules({ forum }: { forum: Forum }) {
  const { t } = useTranslation()
  const need = forum.completion
    ? [
        forum.completion.discussions
          ? t('forum.needDiscussions', { count: forum.completion.discussions })
          : null,
        forum.completion.replies
          ? t('forum.needReplies', { count: forum.completion.replies })
          : null,
        forum.completion.posts ? t('forum.needPosts', { count: forum.completion.posts }) : null,
      ]
        .filter(Boolean)
        .join(', ')
    : ''
  const rules = [
    forum.kind === 'news' ? t('forum.teachersOnly') : null,
    need || null,
    forum.kind === 'qAndA' ? t('forum.qanda') : null,
    forum.kind !== 'news' && !forum.canStartDiscussion && !forum.canReply
      ? t('forum.closed')
      : null,
  ].filter((rule): rule is string => rule !== null)
  return (
    <View style={styles.rules}>
      <Text style={[type.bodyM, styles.muted]}>
        {t(`forum.kind.${forum.kind}`)}
        {forum.byEmail ? `. ${t('forum.byEmail')}` : ''}
      </Text>
      {rules.length > 0 ? (
        <View style={styles.ruleBox}>
          {rules.map((rule) => (
            <View key={rule} style={styles.rule}>
              <Icon name="info" size={18} color={color.onSurfaceVariant} />
              <Text style={[type.bodyM, styles.ink, styles.flex]}>{rule}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  )
}

function DiscussionList({ discussions, now }: { discussions: DiscussionSummary[]; now: number }) {
  const { t } = useTranslation()
  const router = useRouter()
  const ago = useAgo()
  const photos = useFileLinks(
    discussions.flatMap((d) => (d.authorPhoto ? [d.authorPhoto.fileId] : [])),
  )
  return (
    <List>
      {discussions.map((d) => {
        const fresh = d.unread ?? (d.isNew ? 1 : 0)
        const when = ago(d.modifiedAt ?? d.createdAt, now)
        const line =
          d.replies > 0
            ? [d.authorName, t('forum.replies', { count: d.replies }), when]
                .filter(Boolean)
                .join(' · ')
            : [d.authorName, when].filter(Boolean).join(' · ')
        return (
          <ListItem
            key={d.id}
            three
            leading={
              <PersonMark
                name={d.authorName}
                url={d.authorPhoto ? photos.get(d.authorPhoto.fileId) : undefined}
                fileId={d.authorPhoto?.fileId}
              />
            }
            headline={
              <View style={styles.name}>
                {d.pinned || d.locked ? (
                  <View style={styles.mark}>
                    <Icon
                      name={d.pinned ? 'pushPin' : 'lock'}
                      size={16}
                      color={d.pinned ? color.primary : color.onSurfaceVariant}
                    />
                  </View>
                ) : null}
                <Text
                  style={[type.bodyL, styles.ink, styles.flex, fresh > 0 && styles.strong]}
                  numberOfLines={2}
                >
                  {d.name}
                </Text>
              </View>
            }
            supporting={line}
            trailing={
              fresh > 0 ? (
                <Chip kind="small" label={t('forum.new', { count: fresh })} />
              ) : d.hasAttachments ? (
                <Icon name="attachFile" size={18} color={color.onSurfaceVariant} />
              ) : undefined
            }
            accessibilityLabel={[
              d.name,
              line,
              fresh > 0 ? t('forum.new', { count: fresh }) : null,
              d.pinned ? t('forum.pinned') : null,
              d.locked ? t('forum.lockedShort') : null,
            ]
              .filter(Boolean)
              .join(', ')}
            onPress={() =>
              router.push({
                pathname: '/discussion/[id]',
                params: { id: String(d.id), name: d.name },
              })
            }
          />
        )
      })}
    </List>
  )
}

/** Rows on their way (the first load only). */
export function Rows({ label, count = 4 }: { label: string; count?: number }) {
  return (
    <Waiting label={label} style={styles.rows}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} style={styles.row} />
      ))}
    </Waiting>
  )
}

const styles = StyleSheet.create({
  view: { gap: space.lg },
  rules: { gap: space.sm },
  ruleBox: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: color.surfaceContainerHigh,
  },
  rule: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  flex: { flex: 1 },
  name: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs },
  mark: { height: 24, justifyContent: 'center' },
  ink: { color: color.onSurface },
  strong: { fontFamily: 'RobotoFlex-SemiBold' },
  muted: { color: color.onSurfaceVariant },
  rows: { gap: 2 },
  row: { height: 72, borderRadius: radius.xs },
})
