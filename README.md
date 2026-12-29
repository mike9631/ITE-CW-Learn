# CW Learn: Boss Rush

**Learn about green electronics by playing a free, browser-based arcade game.**

[Play CW Learn](https://beeeiruuui.github.io/ITE-CW-Learn/) · [View the source code](https://github.com/beeeiruuui/ITE-CW-Learn)

No download, account, or payment is needed. The game runs in a modern web browser on desktop and mobile devices.

## What you'll learn

The game currently has **7 levels and 81 quiz questions** covering:

- Green electronics
- Singapore Green Plan 2030
- Carbon footprint and emissions
- Electronic waste
- WEEE and environmental standards
- RoHS
- ISO 14001 and producer responsibility

Some topics describe Singaporean or EU policies. Rules can vary by place and change over time, so use the game as a study aid—not as legal or compliance advice.

## How to play

1. Choose an available level and read its study notes.
2. Move your ship to dodge incoming meteors and bosses. Your ship fires automatically.
3. Defeat a boss to get a question. Correct answers are saved for that level; a missed question can appear again later.
4. Earn points, unlock ship colors, and answer **5 questions correctly in a level** to unlock the next level.

Each run starts with **3 lives**. A collision with an enemy costs a life; a wrong quiz answer does not. Levels are endless, so you can keep playing after unlocking the next one.

## Controls

| Action | Keyboard | Touch screen |
| --- | --- | --- |
| Move left | Left Arrow or **A** | Hold the left button |
| Move right | Right Arrow or **D** | Hold the right button |

## Language and accessibility

The game is currently in **English**. Keyboard and touch controls are available. The game uses visual animations and has no sound effects; accessibility has not been formally audited, and very small screens may be harder to use.

## Privacy and saved progress

There are no accounts or game backend. Your progress and unlocked items are saved in your browser on your device, not synced between devices. Clearing the browser's site data may erase that progress.

## Run it on your computer

You need Python 3 to start a local preview. From the project folder, run:

```bash
python -m http.server 8000
```

Then open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) in your browser. Use a local web server rather than opening `index.html` directly, because the game loads JavaScript modules.

## Update the study content

1. Edit `tools/content_source.py`.
2. From the project folder, run `python tools/build_content.py`.
3. Review the generated `content.js` and test the game locally.

The source file contains the answer key and is intended for editing the project. Quiz answers in the published game are hashed for casual obfuscation only; they are not secret or protected from someone inspecting the browser code.

## Project files

- `index.html`, `style.css` — page structure and visual styles
- `app.js`, `arena.js` — game interface and shooter
- `content.js` — generated levels, questions, and shop items
- `tools/content_source.py` — editable study content
- `tools/build_content.py` — content generator
- `assets/` — ship and enemy artwork

## Contributing

Suggestions are welcome, including clearer explanations, corrected study material, translations, and accessibility improvements. Open an [issue](https://github.com/beeeiruuui/ITE-CW-Learn/issues) to report a problem or suggest an idea. Please test gameplay and content changes locally before submitting them.

## License

No license file is currently included. Please contact the maintainers before reusing or redistributing the project.
