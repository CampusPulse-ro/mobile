import { useRouter } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { SectionTitle } from '@/components/List'
import { BAR, TopAppBar } from '@/components/TopAppBar'
import { color, space, type } from '@/theme'
import { ChoiceList, ChoiceRow } from '@/timetable/Choice'
import { setDesignOptions, useDesignOptions } from '@/timetable/compare'

/**
 * Profile → Design options (preview builds only): the two designs Sebastian is comparing on the
 * web too, so he can try both on the phone. Removed with the one he doesn't pick.
 */
export default function DesignOptionsScreen() {
  const { t } = useTranslation()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const options = useDesignOptions()
  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top + BAR }]}>
        <Text style={[type.bodyM, styles.muted]}>{t('design.about')}</Text>
        <SectionTitle>{t('design.transition')}</SectionTitle>
        <ChoiceList>
          <ChoiceRow
            first
            title={t('design.calendar')}
            subtitle={t('design.calendarAbout')}
            selected={options.transition === 'calendar'}
            onPress={() => setDesignOptions({ transition: 'calendar' })}
          />
          <ChoiceRow
            last
            title={t('design.cells')}
            subtitle={t('design.cellsAbout')}
            selected={options.transition === 'cells'}
            onPress={() => setDesignOptions({ transition: 'cells' })}
          />
        </ChoiceList>
        <SectionTitle>{t('design.cell')}</SectionTitle>
        <ChoiceList>
          <ChoiceRow
            first
            title={t('design.refined')}
            subtitle={t('design.refinedAbout')}
            selected={options.cells === 'plus'}
            onPress={() => setDesignOptions({ cells: 'plus' })}
          />
          <ChoiceRow
            last
            title={t('design.d')}
            subtitle={t('design.dAbout')}
            selected={options.cells === 'd'}
            onPress={() => setDesignOptions({ cells: 'd' })}
          />
        </ChoiceList>
      </ScrollView>
      <TopAppBar title={t('design.title')} onBack={() => router.back()} backLabel={t('nav.back')} />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.lg, paddingBottom: space.xxl, gap: space.sm },
  muted: { color: color.onSurfaceVariant, marginTop: space.sm },
})
