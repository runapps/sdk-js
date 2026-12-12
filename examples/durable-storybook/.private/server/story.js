// 有声绘本: a model writes a four-page story, the page approves it or sends it
// back with a note (three rounds at most), then every page gets a picture and
// a narration, saved into the user's files for this app. Durable: it goes on
// with no page open, and a restart of the platform takes it up where it was.
const STYLES = {
  watercolor: "soft watercolor children's picture book illustration, gentle colors, paper texture",
  crayon: "crayon and colored pencil children's drawing style, warm and playful",
  flat: "clean flat vector illustration for a children's book, simple shapes, bright colors",
};
const VOICES = {
  mama: "zh_female_wenroumama_uranus_bigtts",
  kid: "zh_male_naiqimengwa_uranus_bigtts",
  xiaoge: "zh_male_wenrouxiaoge_uranus_bigtts",
};

export default async function (req, { client, step, progress }) {
  const p = req.body || {};
  const topic = String(p.topic || "一只喜欢纸箱的小猫").slice(0, 200);
  const style = STYLES[p.style] || STYLES.watercolor;
  const voice = VOICES[p.voice] || VOICES.mama;
  const book = String(p.book || "book").replace(/[^\w.-]/g, "_").slice(0, 80);

  const write = async (note, last) => {
    const r = await client.chat.create({
      messages: [{
        role: "user",
        content: "为三到六岁的孩子写一个四页的绘本小故事，题目围绕：「" + topic + "」。\n" +
          "只输出 JSON，不要别的内容：{\"title\": \"书名\", \"pages\": [{\"text\": \"这一页朗读的文字，40 到 70 个汉字\", \"scene\": \"这一页画面的英文描述，一句话，写清角色外貌，四页角色外貌一致\"}]}，pages 正好 4 个。" +
          (note ? "\n上一版：" + JSON.stringify(last) + "\n上一版被退回，修改意见：" + note : ""),
      }],
      max_tokens: 3000, response_format: { type: "json_object" },
    });
    const text = String(r.choices[0].message.content);
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    if (!json.title || !Array.isArray(json.pages) || json.pages.length < 4) throw new Error("模型给的故事格式不对，再写一次");
    return { title: String(json.title), pages: json.pages.slice(0, 4).map((x) => ({ text: String(x.text || ""), scene: String(x.scene || "") })) };
  };

  let story = null, note = "";
  for (let round = 1; ; round++) {
    story = await step.do("写故事 " + round, { retries: { limit: 2, delay: "2 seconds" } }, () => write(note, story));
    progress({ stage: "review", round, story });
    const ev = await step.waitForEvent("审阅故事 " + round, { type: "review", timeout: "1 day" });
    if (ev.payload && ev.payload.ok) break;
    note = String((ev.payload && ev.payload.note) || "换一个情节");
    if (round >= 3) throw new NonRetryableError("故事退回了三次，流程结束");
  }

  const pages = story.pages.map((x) => ({ text: x.text }));
  progress({ stage: "making", story, pages });
  for (let i = 0; i < pages.length; i++) {
    pages[i].image = await step.do("第 " + (i + 1) + " 页插图", { retries: { limit: 2, delay: "3 seconds" } }, async () => {
      const r = await client.image.generate("MiniMax Image-01", { prompt: style + ". " + story.pages[i].scene, aspect_ratio: "4:3" });
      const d = (r.data && r.data[0]) || {};
      const f = await client.files.putFromURL("storybook/" + book + "/page-" + (i + 1) + ".png", d.url || d.b64_json);
      return f.url;
    });
    progress({ stage: "making", story, pages });
    pages[i].audio = await step.do("第 " + (i + 1) + " 页朗读", { retries: { limit: 2, delay: "3 seconds" } }, async () => {
      const r = await client.audio.speech("Doubao TTS 2.0", { input: story.pages[i].text, voice });
      const f = await client.files.putFromURL("storybook/" + book + "/page-" + (i + 1) + ".mp3", r.url);
      return f.url;
    });
    progress({ stage: "making", story, pages });
  }
  return { title: story.title, topic, pages };
}
