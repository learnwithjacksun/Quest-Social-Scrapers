/**
 * Comment-to-DM automations: what can be set, which rules each platform has, and how a form becomes what Zernio
 * wants. Pure (no 'server-only'): the form checks with the same rules the server does, and the server never trusts
 * the form.
 *
 * What Zernio does with a matching comment: on Instagram and Facebook it sends the commenter a private message (and
 * can answer publicly too). TikTok, Threads, LinkedIn and YouTube have no private reply, so there the automation only
 * answers publicly. X is refused by Zernio.
 */

export const AUTOMATION_PLATFORMS = ['instagram', 'facebook', 'tiktok', 'threads', 'linkedin', 'youtube'] as const
export const DM_PLATFORMS: readonly string[] = ['instagram', 'facebook']

export const supportsAutomations = (platform: string) => (AUTOMATION_PLATFORMS as readonly string[]).includes(platform)
export const sendsDm = (platform: string) => DM_PLATFORMS.includes(platform)

export const TRIGGERS = [
  { id: 'comment', label: 'Someone comments on a post' },
  { id: 'story_reply', label: 'Someone replies to your story' },
  { id: 'story_mention', label: 'Someone mentions you in their story' },
  { id: 'live_comment', label: 'Someone comments during your live video' },
] as const
export type Trigger = (typeof TRIGGERS)[number]['id']
export const triggerLabel = (id: string) => TRIGGERS.find((t) => t.id === id)?.label ?? 'Someone comments'

export const MATCH_MODES = [
  { id: 'contains', label: 'Contains the keyword', hint: '“price” also matches “priceless”' },
  { id: 'word', label: 'Has the keyword as a word', hint: '“price” matches “the price?” but not “priceless”' },
  { id: 'exact', label: 'Is only the keyword', hint: 'the whole comment is “price”' },
] as const
export type MatchMode = (typeof MATCH_MODES)[number]['id']

export const DELAYS = [
  { seconds: 0, label: 'Right away' },
  { seconds: 60, label: 'After 1 minute' },
  { seconds: 300, label: 'After 5 minutes' },
  { seconds: 1800, label: 'After 30 minutes' },
  { seconds: 3600, label: 'After 1 hour' },
] as const

export const LIMITS = { name: 80, keyword: 60, keywords: 20, dm: 1000, reply: 500, buttons: 3, buttonTitle: 20, url: 500, cooldownMax: 720 } as const

export type AutomationInput = {
  /** set when editing */
  id: string | null
  accountId: string
  /** the account's platform (the server looks it up itself and ignores what the form says) */
  platform: string
  name: string
  trigger: Trigger
  /** the platform's id of one post, or null for any post */
  postId: string | null
  postTitle: string | null
  /** editing an automation bound to a post that isn't out yet (set in Zernio): leave its target alone */
  keepTarget: boolean
  /** answer every comment, whatever it says */
  anyComment: boolean
  keywords: string[]
  matchMode: MatchMode
  typoTolerance: boolean
  excludeKeywords: string[]
  dmMessage: string
  buttons: { title: string; url: string }[]
  /** editing an automation with buttons or cards only Zernio can make: leave its DM extras alone */
  keepDmExtras: boolean
  commentReply: string
  delaySeconds: number
  repeat: 'once' | 'every_comment'
  cooldownHours: number
  active: boolean
}

const isHttps = (value: string) => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname.includes('.')
  } catch {
    return false
  }
}

const uniq = (list: string[]) => {
  const seen = new Set<string>()
  return list.filter((word) => (seen.has(word.toLowerCase()) ? false : (seen.add(word.toLowerCase()), true)))
}

/** Splits "price, link ; info" into clean, distinct words. */
export const splitWords = (text: string): string[] =>
  uniq(
    text
      .split(/[,;\n]/)
      .map((w) => w.trim().replace(/\s+/g, ' '))
      .filter(Boolean),
  )

/** Tidies a form's values (trims, drops empties and repeats) so that what is checked is what is sent. */
export function tidy(input: AutomationInput): AutomationInput {
  const dm = sendsDm(input.platform)
  return {
    ...input,
    name: input.name.trim(),
    keywords: uniq(input.keywords.map((w) => w.trim()).filter(Boolean)),
    excludeKeywords: uniq(input.excludeKeywords.map((w) => w.trim()).filter(Boolean)),
    dmMessage: dm ? input.dmMessage.trim() : '',
    buttons: dm ? input.buttons.map((b) => ({ title: b.title.trim(), url: b.url.trim() })).filter((b) => b.title || b.url) : [],
    commentReply: input.commentReply.trim(),
    postId: input.trigger === 'comment' ? input.postId : null,
    postTitle: input.trigger === 'comment' && input.postId ? input.postTitle?.slice(0, 200) || null : null,
    typoTolerance: input.matchMode === 'word' && input.typoTolerance,
    delaySeconds: dm ? input.delaySeconds : 0,
  }
}

/** The first thing wrong with these values, in words for the person; null when they can be sent. Call on tidy() output. */
export function checkAutomation(input: AutomationInput): string | null {
  const { platform } = input
  if (platform === 'twitter') return 'Zernio can’t run comment automations on X yet.'
  if (!supportsAutomations(platform)) return 'Pick an Instagram, Facebook, TikTok, Threads, LinkedIn or YouTube account.'
  if (!input.accountId) return 'Pick an account.'
  const dm = sendsDm(platform)
  if (!input.name) return 'Give the automation a name.'
  if (input.name.length > LIMITS.name) return `Keep the name under ${LIMITS.name} characters.`
  if (!TRIGGERS.some((t) => t.id === input.trigger)) return 'Pick what starts the automation.'
  if (input.trigger !== 'comment' && platform !== 'instagram') return 'Only Instagram can start from stories and live videos.'

  if (input.postId !== null && !input.postId) return 'Pick a post, or choose any post.'

  if (input.trigger !== 'story_mention') {
    if (input.anyComment) {
      if (input.keywords.length > 0) return 'Either answer every comment, or list keywords, not both.'
    } else if (input.keywords.length === 0) {
      return 'Add at least one keyword, or choose to answer every comment.'
    }
  }
  if (input.keywords.length > LIMITS.keywords || input.excludeKeywords.length > LIMITS.keywords) return `Use at most ${LIMITS.keywords} keywords in each list.`
  if ([...input.keywords, ...input.excludeKeywords].some((w) => w.length > LIMITS.keyword)) return `Keep each keyword under ${LIMITS.keyword} characters.`
  if (!MATCH_MODES.some((m) => m.id === input.matchMode)) return 'Pick how keywords are matched.'

  if (dm) {
    if (!input.dmMessage) return 'Write the message people will get.'
    if (input.dmMessage.length > LIMITS.dm) return `Keep the message under ${LIMITS.dm} characters.`
    if (!input.keepDmExtras) {
      if (input.buttons.length > LIMITS.buttons) return `Use at most ${LIMITS.buttons} buttons.`
      for (const button of input.buttons) {
        if (!button.title) return 'Give every button a label.'
        if (button.title.length > LIMITS.buttonTitle) return `Keep button labels under ${LIMITS.buttonTitle} characters.`
        if (!isHttps(button.url) || button.url.length > LIMITS.url) return 'Button links must be full web addresses starting with https://.'
      }
    }
    if (input.commentReply.length > LIMITS.reply) return `Keep the public reply under ${LIMITS.reply} characters.`
    if (!DELAYS.some((d) => d.seconds === input.delaySeconds)) return 'Pick when the message goes out.'
  } else {
    if (!input.commentReply) return `${platform === 'youtube' ? 'YouTube' : platform === 'tiktok' ? 'TikTok' : platform === 'threads' ? 'Threads' : 'LinkedIn'} can’t send private messages, so write the public reply instead.`
    if (input.commentReply.length > LIMITS.reply) return `Keep the public reply under ${LIMITS.reply} characters.`
  }

  if (input.repeat !== 'once' && input.repeat !== 'every_comment') return 'Pick how often one person can get it.'
  if (input.repeat === 'every_comment' && !(Number.isInteger(input.cooldownHours) && input.cooldownHours >= 1 && input.cooldownHours <= LIMITS.cooldownMax)) {
    return `Wait between 1 and ${LIMITS.cooldownMax} hours before answering the same person again.`
  }
  return null
}

/**
 * The part of what Zernio gets that is the same on create and update. On update every setting is sent (so clearing one
 * works); on create, settings at their default are left out, so Zernio never sees a rule it didn't need.
 */
function shared(input: AutomationInput, update: boolean) {
  const dm = sendsDm(input.platform)
  const keywordless = input.trigger === 'story_mention'
  const buttons = input.buttons.map((b) => ({ type: 'url' as const, title: b.title, url: b.url }))
  return {
    name: input.name,
    ...(keywordless ? {} : { keywords: input.keywords }),
    matchMode: input.matchMode,
    ...(update || input.excludeKeywords.length > 0 ? { excludeKeywords: input.excludeKeywords } : {}),
    ...(update || input.typoTolerance ? { typoTolerance: input.typoTolerance } : {}),
    ...(dm ? { dmMessage: input.dmMessage } : {}),
    ...(dm && !input.keepDmExtras && (update || buttons.length > 0) ? { buttons } : {}),
    ...(update || input.commentReply ? { commentReply: input.commentReply } : {}),
    ...(dm && (update || input.delaySeconds > 0) ? { dmDelaySeconds: input.delaySeconds } : {}),
    repeatPolicy: input.repeat === 'every_comment' ? { mode: 'every_comment' as const, cooldownHours: input.cooldownHours } : { mode: 'once' as const },
    isActive: input.active,
  }
}

export function createBody(input: AutomationInput, profileId: string) {
  return {
    profileId,
    accountId: input.accountId,
    trigger: input.trigger,
    ...shared(input, false),
    ...(input.postId ? { platformPostId: input.postId, targetType: 'post' as const, ...(input.postTitle ? { postTitle: input.postTitle } : {}) } : {}),
  }
}

export function updateBody(input: AutomationInput) {
  return {
    ...shared(input, true),
    // the target moves as a unit: all four set, or all four cleared (= any post); left out, it stays as it is
    ...(input.keepTarget
      ? {}
      : input.postId
        ? { platformPostId: input.postId, targetType: 'post' as const, postTitle: input.postTitle, postId: null }
        : { platformPostId: null, targetType: null, postTitle: null, postId: null }),
  }
}
