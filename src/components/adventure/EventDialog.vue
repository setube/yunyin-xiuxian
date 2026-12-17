<template>
  <!-- 档名一律取自 core/eventTier;标题取事件自身名,结算后 pendingEventId 已清,沿用上次记下的 -->
  <BaseModal :open="open" :closable="false" :title="def?.title ?? lastTitle">
    <!-- 抉择阶段 -->
    <template v-if="!result && def">
      <!-- 档位横幅:名字 + 多久撞上一次;频率由 tierOddsText 按引擎闸门顺序与 data/constants 的概率现算 -->
      <div class="mb-2.5 rounded-md border-l-2 bg-ink/4 px-2.5 py-1.5" :style="{ borderColor: tierDef.color }">
        <p class="flex items-center gap-2">
          <span class="chip-ink text-[10px]" :style="{ color: tierDef.color }">{{ tierDef.name }}</span>
          <span class="text-[10px] tabular text-ink-faint">{{ tierOdds }}</span>
        </p>
      </div>
      <!-- 遗产回声(叙事,无数值) -->
      <p v-if="narrative.echo" class="mb-2 rounded-md border border-azure/30 px-3 py-2 text-[12px] leading-relaxed text-azure">
        {{ narrative.echo.line }}
      </p>
      <!-- 余波文本:完成过的事件再遇时概率出现 -->
      <p v-else-if="narrative.aftermath" class="mb-2 border-l-2 border-gold-ink/60 pl-2 text-[11px] text-gold-ink">
        {{ narrative.aftermath }}
      </p>
      <p class="text-[13px] leading-relaxed text-ink-soft">{{ def.text }}</p>
      <div class="mt-4 space-y-2">
        <button
          v-for="(choice, idx) in def.choices"
          :key="idx"
          class="w-full rounded-lg border px-4 py-2.5 text-left font-kai text-[14px] tracking-widest transition-all"
          :class="choiceAvailable(choice, tier) ? 'border-ink/25 text-ink active:scale-98 active:bg-ink/5' : 'border-ink/10 text-ink-faint'"
          :disabled="!choiceAvailable(choice, tier)"
          @click="choose(idx)"
        >
          {{ choice.label }}
          <span v-if="choiceHintText(choice, tier)" class="ml-2 text-[11px] font-normal text-ink-faint">
            {{ choiceHintText(choice, tier) }}
          </span>
        </button>
      </div>
    </template>
    <!-- 结果阶段 -->
    <template v-else-if="result">
      <p class="mb-1.5 text-[10px] text-ink-faint">{{ tierDef.name }}</p>
      <p class="text-[13px] leading-relaxed text-ink-soft animate-ink-pop">{{ result.outcomeText }}</p>
      <ul v-if="result.lines.length" class="mt-3 space-y-1.5">
        <li v-for="(line, i) in result.lines" :key="i" class="rounded bg-paper-deep/70 px-3 py-1.5 text-[12px] text-ink tabular">
          {{ line }}
        </li>
      </ul>
    </template>
    <template v-if="result" #footer>
      <button class="btn-seal w-full" @click="finish">继续赶路</button>
    </template>
  </BaseModal>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue'
  import { useAdventureStore } from '@/stores/adventure'
  import { eventDef } from '@/data/events'
  import { choiceAvailable, resolveEventChoice, type EventResolution } from '@/core/eventEngine'
  import { pendingChainStages } from '@/core/eventEngine'
  import { usePlayerStore } from '@/stores/player'
  import { afterEventResolved, exploreEventChance } from '@/core/exploration'
  import { rollEventNarrative, type EventNarrative } from '@/core/fortuneEcho'
  import { rng } from '@/utils/random'
  import { eventTierDef, eventTierOf, tierOddsText, type EventTier } from '@/core/eventTier'
  import { choiceHintText } from '@/ui/eventText'
  import BaseModal from '@/components/common/BaseModal.vue'

  const adventure = useAdventureStore()

  const result = ref<EventResolution | null>(null)
  /** 本次事件的叙事快照:事件 id 一变就重掷一次,重渲染只读它;不许组件级锁死,也不许在 computed 里掷 */
  const narrative = ref<EventNarrative>({ eventId: '', echo: null, aftermath: null })

  const def = computed(() => (adventure.pendingEventId ? eventDef(adventure.pendingEventId) : undefined))
  /** 当前档位;结算时 pendingEventId 已清(Tick 里 setPendingEvent(null)),沿用上次算出的,免得横幅闪成「际遇」 */
  const tierId = ref<EventTier>('jingyu')
  /** 结算时事件定义已查不到,名字一并记下 */
  const lastTitle = ref('际遇')
  watch(
    () => adventure.pendingEventId,
    id => {
      if (!id) return
      // 新事件到来时,上一件事的结果页必须让位:否则标题换成新事件、正文仍是旧结果,
      // 且结果页优先于新事件的抉择页,玩家会一直看着旧结果
      result.value = null
      tierId.value = eventTierOf(id)
      const def = eventDef(id)
      lastTitle.value = def?.title ?? lastTitle.value
      narrative.value = def
        ? rollEventNarrative(id, def.title, adventure.eventMemories, () => rng.float(0, 1))
        : { eventId: id, echo: null, aftermath: null }
    },
    { immediate: true }
  )
  /** 档位定义(名字/颜色)与概率文案 */
  const tierDef = computed(() => eventTierDef(tierId.value))
  // 「约每 N 程一次」须与引擎真掷同一条乘法链(星象/福缘/区域事件 eventMult),不用裸基础值
  const tierOdds = computed(() =>
    tierOddsText(
      tierId.value,
      chainPending.value,
      exploreEventChance(adventure.currentRegion?.id ?? '', usePlayerStore().finalStats.mods)
    )
  )
  /** 有无缘在续:奇缘与机缘的实际概率都受它影响(见 core/eventTier.tierChances) */
  const chainPending = computed(() => pendingChainStages(usePlayerStore().major).length > 0)
  const tier = computed(() => adventure.currentRegion?.tier ?? 1)
  const open = computed(() => def.value !== undefined || result.value !== null)

  function choose(idx: number): void {
    if (!def.value) return
    const choice = def.value.choices[idx]
    if (!choice || !choiceAvailable(choice, tier.value)) return
    result.value = resolveEventChoice(def.value, idx, tier.value)
    afterEventResolved(Date.now())
  }

  function finish(): void {
    result.value = null
  }
</script>
