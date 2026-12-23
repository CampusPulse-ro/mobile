import { useTranslation } from 'react-i18next'
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native'

import { Button } from '@/components/Button'
import { Icon } from '@/components/Icon'
import { List, ListItem } from '@/components/List'
import { MenuButton, type MenuItem } from '@/components/Menu'
import { LoadingIndicator } from '@/components/Shape'
import { Sheet } from '@/components/Sheet'
import { Text } from '@/components/Text'
import { FILE_TYPE_ICON, fileTypeOf } from '@/courses/model'
import { color, radius, space, type } from '@/theme'

import { useAssignmentText } from '../text'
import { convert, SymbolsMissing } from './convert'
import type { Offer } from './offers'
import { convertOnServer, serverFailure } from './serverConvert'
import {
  moveFile,
  replaceWithResult,
  scratchFile,
  setConverting,
  setFailed,
  type Stage,
  type StagedFile,
} from './staging'
import type { Source } from './sources'

/**
 * Runs an offered conversion on the stage's rows, in the list's order: on the phone, or through
 * CampusPulse's converter for an office file. The result takes the rows' place (Undo-able); a
 * failure stays on the rows.
 */
export async function runOffer(
  key: string,
  stage: Stage,
  offer: Offer,
  zipName: string,
  options?: { dropSymbols: boolean },
) {
  const files = stage.files.filter((f) => offer.ids.includes(f.id))
  if (files.length === 0) return false
  setConverting(key, offer.ids)
  const target = scratchFile(key, 'result')
  try {
    const made =
      offer.kind === 'server'
        ? await convertOnServer(files[0], target)
        : await convert(offer.kind, files, target, zipName, files[0].from ?? undefined, options)
    replaceWithResult(key, offer.ids, { uri: target.uri, ...made })
    return true
  } catch (error) {
    if (target.exists) target.delete()
    if (error instanceof SymbolsMissing)
      setFailed(key, { ids: offer.ids, reason: 'symbols', symbols: error.symbols })
    else
      setFailed(key, {
        ids: offer.ids,
        reason: offer.kind === 'server' ? serverFailure(error) : 'unreadable',
      })
    return false
  }
}

/** A conversion's button label, the web's words. */
export function useOfferLabel() {
  const { t } = useTranslation()
  return (offer: Offer) => {
    switch (offer.kind) {
      case 'imagesToPdf':
        return offer.ids.length > 1
          ? t('assign.combineImages', { count: offer.ids.length })
          : t('assign.convertPdf')
      case 'pdfsToPdf':
        return t('assign.combinePdfs', { count: offer.ids.length })
      case 'zip':
        return t('assign.zip')
      case 'shrink':
        return t('assign.shrink')
      default:
        return t('assign.convertPdf')
    }
  }
}

/** As many as fit in a line or two. */
const SYMBOLS_NAMED = 20

/** Why a conversion failed, in words. */
export function useFailureText() {
  const { t } = useTranslation()
  return ({ reason, symbols = [] }: NonNullable<Stage['failed']>, name: string) => {
    switch (reason) {
      case 'symbols':
        return t('assign.symbolsMissing', {
          symbols: `${symbols.slice(0, SYMBOLS_NAMED).join(' ')}${symbols.length > SYMBOLS_NAMED ? ' …' : '.'}`,
        })
      case 'passwordProtected':
        return t('file.passwordProtected')
      case 'tooBig':
        return t('file.tooBigToPreview')
      case 'limit':
        return t('file.previewLimit')
      case 'converter':
        return t('assign.converterOff')
      case 'serverFailed':
        return t('file.cantPreview')
      default:
        return t('assign.convertFailed', { name })
    }
  }
}

/**
 * A staged file (`mobile-d/04` §4.6): its type, name and size, what's wrong with it, the offer
 * that fixes it, "from 3 files" with Undo after a conversion, the shape loader while converting.
 * Tapping it previews it; ⋮ (and TalkBack's actions) move it up or down and remove it.
 */
export function StagedRow({
  stageKey,
  file,
  index,
  total,
  problems,
  offer,
  converting,
  failure,
  onWithout,
  disabled,
  onOffer,
  onUndo,
  onRemove,
  onPreview,
}: {
  stageKey: string
  file: StagedFile
  index: number
  total: number
  problems: string[]
  offer: Offer | null
  converting: boolean
  failure: string | null
  /** Converts it all the same, without the characters it can't show. */
  onWithout: (() => void) | null
  disabled: boolean
  onOffer: (offer: Offer) => void
  onUndo: () => void
  onRemove: () => void
  onPreview: () => void
}) {
  const { t } = useTranslation()
  const text = useAssignmentText()
  const offerLabel = useOfferLabel()
  const move = (by: -1 | 1) => {
    const position = moveFile(stageKey, file.id, by)
    AccessibilityInfo.announceForAccessibility(
      t('assign.moved', { name: file.name, position, total }),
    )
  }
  const menu: MenuItem[] = [
    {
      icon: 'arrowUpward',
      label: t('assign.moveUp'),
      onPress: () => move(-1),
      disabled: index === 0,
    },
    {
      icon: 'arrowDownward',
      label: t('assign.moveDown'),
      onPress: () => move(1),
      disabled: index === total - 1,
    },
    { icon: 'close', label: t('assign.remove', { name: file.name }), onPress: onRemove },
  ]
  const supporting = [
    file.from
      ? t('assign.from', {
          name:
            file.from.length === 1
              ? file.from[0].name
              : t('assign.fromFiles', { count: file.from.length }),
        })
      : t('assignments.edit.newFile'),
    file.size !== null ? text.size(file.size) : t('assignments.edit.sizeUnknown'),
  ].join(' · ')
  return (
    <View
      style={[styles.row, (problems.length > 0 || failure) && styles.problem]}
      accessibilityActions={[
        { name: 'moveUp', label: t('assign.moveUp') },
        { name: 'moveDown', label: t('assign.moveDown') },
      ]}
      onAccessibilityAction={(e) => move(e.nativeEvent.actionName === 'moveUp' ? -1 : 1)}
    >
      <View style={styles.top}>
        <View style={styles.icon}>
          {converting ? (
            <LoadingIndicator size={24} contained={false} tint={color.primary} />
          ) : (
            <Icon name={FILE_TYPE_ICON[fileTypeOf(file.name)]} color={color.onSurfaceVariant} />
          )}
        </View>
        <Pressable
          style={styles.flex}
          onPress={onPreview}
          disabled={disabled || converting}
          accessibilityRole="button"
          accessibilityLabel={[file.name, supporting, ...problems, failure]
            .filter(Boolean)
            .join(', ')}
          accessibilityHint={t('assign.previewHint')}
        >
          <Text style={[type.bodyL, styles.ink]} numberOfLines={2}>
            {file.name}
          </Text>
          <Text style={[type.bodyM, styles.muted]}>
            {converting ? t('assign.converting') : supporting}
          </Text>
          {problems.map((problem) => (
            <Text key={problem} style={[type.bodyM, styles.error]}>
              {problem}
            </Text>
          ))}
          {failure ? <Text style={[type.bodyM, styles.error]}>{failure}</Text> : null}
          {file.from && !converting ? (
            <Text style={[type.bodyM, styles.ink]}>{t('assign.checkConverted')}</Text>
          ) : null}
        </Pressable>
        <MenuButton label={t('assign.fileMenu', { name: file.name })} items={menu} />
      </View>
      {(offer && !converting) || file.from || onWithout ? (
        <View style={styles.actions}>
          {onWithout ? (
            <Button
              label={t('assign.convertWithout')}
              icon="pictureAsPdf"
              variant="tonal"
              size="sm"
              disabled={disabled}
              onPress={onWithout}
            />
          ) : offer && !converting ? (
            <Button
              label={offerLabel(offer)}
              icon={offer.kind === 'shrink' ? 'aspectRatio' : 'pictureAsPdf'}
              variant="tonal"
              size="sm"
              disabled={disabled}
              onPress={() => onOffer(offer)}
            />
          ) : null}
          {file.from ? (
            <Button
              label={t('assign.undo')}
              icon="undo"
              variant="text"
              size="sm"
              disabled={disabled}
              onPress={onUndo}
            />
          ) : null}
        </View>
      ) : null}
      {offer?.kind === 'server' && !converting ? (
        <Text style={[type.bodyS, styles.muted]}>{t('assign.serverConvertNote')}</Text>
      ) : null}
    </View>
  )
}

/** A set-level offer: "4 images:" then Combine 4 images into one PDF. */
export function OfferStrip({
  lead,
  offer,
  disabled,
  onOffer,
}: {
  lead: string
  offer: Offer
  disabled: boolean
  onOffer: (offer: Offer) => void
}) {
  const offerLabel = useOfferLabel()
  return (
    <View style={styles.strip}>
      <Text style={[type.bodyM, styles.onTonal, styles.flex]}>{lead}</Text>
      <Button
        label={offerLabel(offer)}
        variant="text"
        size="sm"
        disabled={disabled}
        onPress={() => onOffer(offer)}
      />
    </View>
  )
}

/**
 * Add: where files come from (`mobile-d/04` §4.6), the scanner first when the assignment takes
 * PDF. Each source adds to the list, so files can come from several places before anything goes.
 */
export function AddSheet({
  open,
  scanFirst,
  canScan,
  onClose,
  onPick,
}: {
  open: boolean
  scanFirst: boolean
  canScan: boolean
  onClose: () => void
  onPick: (source: Source) => void
}) {
  const { t } = useTranslation()
  const scan = canScan ? (
    <ListItem
      key="scan"
      icon="documentScanner"
      headline={t('assign.source.scan')}
      supporting={t('assign.source.scanAbout')}
      onPress={() => onPick('scan')}
    />
  ) : null
  const rest = [
    <ListItem
      key="camera"
      icon="photoCamera"
      headline={t('assign.source.camera')}
      onPress={() => onPick('camera')}
    />,
    <ListItem
      key="photos"
      icon="photoLibrary"
      headline={t('assign.source.photos')}
      supporting={t('assign.source.photosAbout')}
      onPress={() => onPick('photos')}
    />,
    <ListItem
      key="files"
      icon="folder"
      headline={t('assign.source.files')}
      supporting={t('assign.source.filesAbout')}
      onPress={() => onPick('files')}
    />,
  ]
  return (
    <Sheet open={open} onClose={onClose} closeLabel={t('common.close')}>
      <View style={styles.sheet}>
        <Text accessibilityRole="header" style={[type.titleL, styles.ink]}>
          {t('assign.source.title')}
        </Text>
        <List>{scanFirst ? [scan, ...rest] : [...rest, scan]}</List>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  row: {
    gap: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: color.surfaceContainer,
  },
  problem: { borderColor: color.error },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.lg },
  icon: { width: 24, alignItems: 'center' },
  flex: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingLeft: 40 },
  ink: { color: color.onSurface },
  muted: { color: color.onSurfaceVariant },
  error: { color: color.error },
  onTonal: { color: color.onSecondaryContainer },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    paddingVertical: space.xs,
    borderRadius: radius.lg,
    backgroundColor: color.secondaryContainer,
  },
  sheet: { gap: space.md, paddingHorizontal: space.xl, paddingBottom: space.xl },
})
