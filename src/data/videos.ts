import { VideoData, Sentence } from "../types";

export const SAMPLE_VIDEOS: VideoData[] = [
  {
    id: "evie-podcast",
    youtubeId: "GbQ5TWnIBeA",
    title: "Do Extroverts Speak Better English? | The English Podcast",
    channel: "English with Evie",
    views: "834K views • 4 months ago",
    duration: "17:25",
    durationSeconds: 1045,
    thumb: "https://i.ytimg.com/vi/GbQ5TWnIBeA/hqdefault.jpg",
    avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=120&q=80",
    hasPunctuation: true,
    isManualCaption: true,
    captionQuality: "recommended",
    sentences: [
      {
            "id": 1,
            "start": 0,
            "end": 7,
            "text": "Hello. My name is Evie from the YouTube channel English with Evie.",
            "ko": "안녕하세요. 유튜브 채널 English with Evie의 에비입니다."
      },
      {
            "id": 2,
            "start": 7,
            "end": 16,
            "text": "And you are listening to the English podcast, a podcast designed to make English a part of your life.",
            "ko": "영어를 일상의 일부로 만들기 위해 기획된 잉글리시 팟캐스트를 듣고 계십니다."
      },
      {
            "id": 3,
            "start": 16,
            "end": 22,
            "text": "Today, we are going to be talking all about personality types.",
            "ko": "오늘 우리는 성격 유형에 대해 이야기해 볼 것입니다."
      },
      {
            "id": 4,
            "start": 22,
            "end": 29.6,
            "text": "Personality types in particular being an introvert versus being an extrovert.",
            "ko": "특히 내향적인 사람과 외향적인 사람이라는 성격 유형에 대해서요."
      },
      {
            "id": 5,
            "start": 29.6,
            "end": 35.6,
            "text": "This podcast is designed for English learners to use while they are doing other things.",
            "ko": "이 팟캐스트는 영어 학습자들이 다른 일을 하면서 들을 수 있도록 제작되었습니다."
      },
      {
            "id": 6,
            "start": 35.6,
            "end": 45.9,
            "text": "So, listen to this while you are cleaning your bedroom, while you are walking the dog, listen to this podcast while you are on the way to work.",
            "ko": "방을 청소할 때나 강아지를 산책시킬 때, 출근하는 길에 이 팟캐스트를 들어보세요."
      },
      {
            "id": 7,
            "start": 45.9,
            "end": 49.2,
            "text": "Um I want you to practice listening.",
            "ko": "음, 여러분이 듣기 연습을 많이 해보셨으면 좋겠습니다."
      },
      {
            "id": 8,
            "start": 49.2,
            "end": 52.3,
            "text": "Practice listening while you are doing other things.",
            "ko": "다른 활동을 하면서도 귀를 열어두고 듣는 연습을 해보세요."
      },
      {
            "id": 9,
            "start": 52.3,
            "end": 54.6,
            "text": "We're studying right now, okay?",
            "ko": "우리는 지금 공부하고 있는 거예요, 아시겠죠?"
      },
      {
            "id": 10,
            "start": 54.6,
            "end": 57.5,
            "text": "This um This counts as homework.",
            "ko": "이것도 음, 일종의 영어 숙제에 해당한답니다."
      },
      {
            "id": 11,
            "start": 57.5,
            "end": 59,
            "text": "All right?"
      },
      {
            "id": 12,
            "start": 59,
            "end": 63.3,
            "text": "I have brought a coffee with me today for the podcast."
      },
      {
            "id": 13,
            "start": 63.3,
            "end": 66.2,
            "text": "So, I have a I have an iced coffee with me."
      },
      {
            "id": 14,
            "start": 66.2,
            "end": 76.5,
            "text": "And I thought it could be really interesting to speak about the idea of being an introvert versus being an extrovert."
      },
      {
            "id": 15,
            "start": 76.5,
            "end": 81,
            "text": "So, introverts and extroverts."
      },
      {
            "id": 16,
            "start": 81,
            "end": 85.4,
            "text": "This might be a term that you are familiar with already."
      },
      {
            "id": 17,
            "start": 85.4,
            "end": 91.4,
            "text": "I know some people are interested in like personality tests and things like this."
      },
      {
            "id": 18,
            "start": 91.4,
            "end": 99.7,
            "text": "But, just in case you do not know what is an introvert or an extrovert, you haven't heard these terms before."
      },
      {
            "id": 19,
            "start": 99.7,
            "end": 110.3,
            "text": "Uh it's basically a way of describing how outgoing somebody is, how much they like to be around people."
      },
      {
            "id": 20,
            "start": 110.3,
            "end": 117.6,
            "text": "So, if you are extroverted, it means that you are somebody who loves to be surrounded by people."
      },
      {
            "id": 21,
            "start": 117.6,
            "end": 119,
            "text": "hanging out with people."
      },
      {
            "id": 22,
            "start": 119,
            "end": 120.7,
            "text": "It gives you energy."
      },
      {
            "id": 23,
            "start": 120.7,
            "end": 123.2,
            "text": "It makes you super happy."
      },
      {
            "id": 24,
            "start": 123.2,
            "end": 133,
            "text": "Extroverts are usually very confident and they have lots of friends and they love being at like a house party."
      },
      {
            "id": 25,
            "start": 133,
            "end": 151.5,
            "text": "If they could walk into a room full of people that they don't know, for them that's like the dream, Meanwhile, for introverts, the association is that they are more a little bit more shy, I suppose."
      },
      {
            "id": 26,
            "start": 151.5,
            "end": 154.3,
            "text": "Maybe more reserved, we would say."
      },
      {
            "id": 27,
            "start": 154.3,
            "end": 160.4,
            "text": "They maybe prefer to be with people who they know very, very well."
      },
      {
            "id": 28,
            "start": 160.4,
            "end": 164.8,
            "text": "And often introverts really like to be by themselves."
      },
      {
            "id": 29,
            "start": 164.8,
            "end": 182.5,
            "text": "If they are under stress or if an introvert feels like everything in the world is too much, they're maybe more likely to spend some time alone as opposed to seeking out lots of people, trying to find lots of people to to hang out with."
      },
      {
            "id": 30,
            "start": 182.5,
            "end": 196.9,
            "text": "I think this is a really a really interesting topic because there's lots of tests and things that you can do to work out if you as a person are more introverted or more extroverted."
      },
      {
            "id": 31,
            "start": 196.9,
            "end": 204.9,
            "text": "For example, you can just do like a full-on personality test."
      },
      {
            "id": 32,
            "start": 204.9,
            "end": 209.2,
            "text": "Uh there's one which is really, really popular called the Myers-Briggs."
      },
      {
            "id": 33,
            "start": 209.2,
            "end": 211.6,
            "text": "Is it the Myers-Briggs?"
      },
      {
            "id": 34,
            "start": 211.6,
            "end": 214.7,
            "text": "Oh, it's a it's an MBTI."
      },
      {
            "id": 35,
            "start": 214.7,
            "end": 222.3,
            "text": "It's an MBTI test or the website is called 16 personality types test."
      },
      {
            "id": 36,
            "start": 222.3,
            "end": 225.8,
            "text": "I will link it below if you want to have a go."
      },
      {
            "id": 37,
            "start": 225.8,
            "end": 233.7,
            "text": "And it's basically a test that you can do to see like exactly what your personality type is."
      },
      {
            "id": 38,
            "start": 233.7,
            "end": 242.2,
            "text": "So, if you do this test, it will tell you whether you are introverted or These tests are really interesting."
      },
      {
            "id": 39,
            "start": 242.2,
            "end": 248.7,
            "text": "I know that in some countries, they are sort of valued or better known than in other countries."
      },
      {
            "id": 40,
            "start": 248.7,
            "end": 256,
            "text": "So, lots of my Korean friends and and Korean students, they all know their their personality type from this test."
      },
      {
            "id": 41,
            "start": 256,
            "end": 259.7,
            "text": "So, I did that test and I'll tell you what mine was."
      },
      {
            "id": 42,
            "start": 259.7,
            "end": 261.2,
            "text": "I was an INFJ."
      },
      {
            "id": 43,
            "start": 261.2,
            "end": 285.3,
            "text": "The other way that people say you can tell whether you are more introverted or extroverted as a person is if you go and hang out with like a big group of You know, maybe some of them are your friends, but some of them are new people and you're you're socializing with loads of people during an evening."
      },
      {
            "id": 44,
            "start": 285.3,
            "end": 293.6,
            "text": "Does that experience Does it give you energy or does it take energy away?"
      },
      {
            "id": 45,
            "start": 293.6,
            "end": 307.9,
            "text": "if you are an introvert, if it drains you, if you feel like, \"Okay, that social interaction was like really fun, but now I need to recharge.\" then probably you are more of an introvert."
      }
]
  },
  {
    id: "ted-habits",
    youtubeId: "75d_29QWELk",
    title: "Atomic Habits: How Tiny Changes Create Remarkable Results",
    channel: "TED • James Clear",
    views: "14M views • 2 years ago",
    duration: "13:40",
    durationSeconds: 820,
    thumb: "https://i.ytimg.com/vi/75d_29QWELk/hqdefault.jpg",
    avatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80",
    hasPunctuation: true,
    isManualCaption: true,
    captionQuality: "recommended",
    sentences: [
      { id: 1, start: 0.0, end: 4.5, text: "Changes that seem small and unimportant at first", ko: "처음에는 사소하고 무의미해 보이는 변화들이" },
      { id: 2, start: 4.5, end: 9.0, text: "will compound into remarkable results over time.", ko: "시간이 지남에 따라 놀라운 결과로 복리처럼 쌓입니다." },
      { id: 3, start: 9.0, end: 14.2, text: "If you get one percent better each day for one year,", ko: "만약 여러분이 1년 동안 매일 1퍼센트씩 발전한다면," },
      { id: 4, start: 14.2, end: 18.8, text: "you'll end up thirty-seven times better by the end.", ko: "결국에는 37배나 더 나은 사람이 되어 있을 것입니다." },
      { id: 5, start: 18.8, end: 24.0, text: "Habits are the compound interest of self-improvement.", ko: "습관은 자기 계발의 복리와 같습니다." }
    ]
  },
  {
    id: "can-adults-learn",
    youtubeId: "3kaql-QJgrA",
    title: "Can Adults Learn a New Language? | English with Evie",
    channel: "English with Evie",
    views: "조회수 48만회",
    duration: "25:44",
    durationSeconds: 1544,
    thumb: "https://i.ytimg.com/vi/3kaql-QJgrA/hqdefault.jpg",
    avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=120&q=80",
    hasPunctuation: true,
    isManualCaption: true,
    captionQuality: "recommended",
    sentences: [
      { id: 1, start: 0.0, end: 5.5, text: "Can adults actually learn a new language as effectively as children?", ko: "어른들도 과연 아이들만큼 효과적으로 새로운 언어를 배울 수 있을까요?" },
      { id: 2, start: 5.5, end: 11.2, text: "The short answer is yes, but our brains process new sounds differently.", ko: "결론부터 말하자면 가능합니다. 다만 어른의 뇌는 새로운 소리를 다르게 처리합니다." },
      { id: 3, start: 11.2, end: 17.0, text: "Adults have an analytical advantage that young kids simply do not have.", ko: "성인은 어린 아이들에게는 없는 뛰어난 분석적 학습 능력을 갖추고 있습니다." },
      { id: 4, start: 17.0, end: 23.5, text: "Consistent exposure and active shadowing practice make all the difference.", ko: "지속적인 청취 노출과 적극적인 섀도잉 연습이 학습의 성패를 가릅니다." }
    ]
  },
  {
    id: "moving-to-canada",
    youtubeId: "C4Acd_5itrA",
    title: "I'm moving to Canada | English with Evie",
    channel: "English with Evie",
    views: "조회수 62만회",
    duration: "23:27",
    durationSeconds: 1407,
    thumb: "https://i.ytimg.com/vi/C4Acd_5itrA/hqdefault.jpg",
    avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=120&q=80",
    hasPunctuation: true,
    isManualCaption: false, // ⭐️ 구둣점 있는 자동 자막
    captionQuality: "recommended",
    sentences: [
      { id: 1, start: 0.0, end: 4.8, text: "So I have some really huge personal news to share with all of you today.", ko: "오늘 여러분 모두에게 전해드릴 정말 큰 개인적인 소식이 있습니다." },
      { id: 2, start: 4.8, end: 10.5, text: "After months of careful planning, I have officially decided to move to Canada.", ko: "몇 달 동안 신중하게 고민한 끝에, 공식적으로 캐나다 이주를 결정했습니다." },
      { id: 3, start: 10.5, end: 16.0, text: "It is terrifying and exciting at the exact same moment.", ko: "정말 긴장되면서도 동시에 말할 수 없이 설렙니다." }
    ]
  },
  {
    id: "shorts-expression",
    youtubeId: "dWOopW9KjEM",
    title: "미국인은 '신경 안 써'를 이렇게 말해요! #shorts",
    channel: "Shorts 쉐도잉",
    views: "조회수 120만회",
    duration: "Shorts",
    durationSeconds: 45,
    thumb: "https://i.ytimg.com/vi/dWOopW9KjEM/hqdefault.jpg",
    avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80",
    hasPunctuation: true,
    isManualCaption: true,
    captionQuality: "recommended",
    sentences: [
      { id: 1, start: 0.0, end: 3.5, text: "Don't just say 'I don't care.' Native speakers use this natural phrase.", ko: "단순히 'I don't care'라고만 하지 마세요. 원어민들은 이 자연스러운 표현을 씁니다." },
      { id: 2, start: 3.5, end: 7.2, text: "\"It doesn't bother me at all.\" Listen carefully and shadow along.", ko: "\"전혀 신경 쓰이지 않아.\" 주의 깊게 듣고 따라 말해보세요." }
    ]
  },
  {
    id: "busy-person-podcast",
    youtubeId: "obQgWiSX8tY",
    title: "How to study English as a busy person | The English Podcast",
    channel: "English with Evie",
    views: "조회수 12만회",
    duration: "15:45",
    durationSeconds: 945,
    thumb: "https://i.ytimg.com/vi/obQgWiSX8tY/hqdefault.jpg",
    avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=120&q=80",
    hasPunctuation: true,
    isManualCaption: true,
    captionQuality: "recommended",
    sentences: [
      { id: 1, start: 0.0, end: 5.2, text: "Finding time to practice English every single day can feel impossible.", ko: "매일 영어를 공부할 시간을 내는 것은 불가능하게 느껴질 수 있습니다." },
      { id: 2, start: 5.2, end: 11.0, text: "The secret is turning dead time during your commute into listening loops.", ko: "그 비결은 출퇴근 중 자투리 시간을 짧은 반복 리스닝 루프로 전환하는 것입니다." }
    ]
  }
];

export function formatTime(seconds: number, isLive?: boolean): string {
  if (isLive || !isFinite(seconds) || seconds === Infinity) return "LIVE";
  if (isNaN(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

/**
 * 주어진 재생 시간(time)에 해당하는 가장 적합한 문장의 인덱스를 찾습니다.
 * - 문장 재생 구간 [start, end]에 일치할 경우 즉시 반환 (이진 탐색 O(log N))
 * - 문장과 문장 사이 묵음/호흡 간격(pause gap)일 경우, 직전 문장 또는 1.5초 이내 다가오는 다음 문장을 반환
 * - 절대 음수(-1)나 엉뚱한 0번 문장으로 튕기지 않음
 */
export function findSentenceIndexByTime(sentences: Sentence[] | undefined | null, time: number): number {
  if (!sentences || sentences.length === 0) return 0;
  if (isNaN(time) || time <= 0) return 0;

  const len = sentences.length;

  // 1. time이 첫 문장 시작 전인 경우 (인트로 등) -> 첫 문장
  if (time < sentences[0].start) {
    return 0;
  }

  // 2. time이 마지막 문장 끝 이후인 경우 -> 마지막 문장
  if (time >= sentences[len - 1].end) {
    return len - 1;
  }

  // 3. 이진 탐색 (O(log N))으로 직접 일치하는 문장 검색
  let low = 0;
  let high = len - 1;
  let lastStartedIdx = -1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const s = sentences[mid];
    if (time < s.start) {
      high = mid - 1;
    } else if (time > s.end) {
      lastStartedIdx = mid;
      low = mid + 1;
    } else {
      // 정확한 문장 발화 구간 일치!
      return mid;
    }
  }

  // 4. 발화 간 묵음 구간 처리 (lastStartedIdx와 그 다음 문장 사이)
  if (lastStartedIdx >= 0) {
    const nextIdx = lastStartedIdx + 1;
    if (nextIdx < len) {
      const nextS = sentences[nextIdx];
      // 다음 문장 시작 1.5초 전이면 다음 문장 선제 하이라이트
      if (nextS && nextS.start - time <= 1.5) {
        return nextIdx;
      }
    }
    // 그렇지 않으면 직전 문장 유지
    return lastStartedIdx;
  }

  return 0;
}
