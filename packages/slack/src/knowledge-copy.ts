export function channelLearningIntro(ideas = true) {
  return [
    ":books: I read public channels to learn how your team works. I keep short notes with links to Slack. Message text is cleared after I process it.",
    ...(ideas
      ? [
          ":bulb: I’ll send ideas as I learn. Type `ideas off` in a DM or tag me with it in a channel to mute ideas there.",
        ]
      : []),
    ":mag: Tag me with `knowledge` to see what I learned in a channel. Use `forget <ID>` to remove a fact from my answers.",
  ].join("\n\n");
}
