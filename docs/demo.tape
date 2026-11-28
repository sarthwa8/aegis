# Re-record the README demo:  npm run build && vhs docs/demo.tape
# Uses `aegis demo` (scripted agent, real budget engine, no API key).
Output docs/demo.gif
Set Shell "bash"
Set FontSize 16
Set Width 1180
Set Height 700
Set Padding 22
Set Framerate 24
Set TypingSpeed 55ms
Set Theme { "name": "aegis", "background": "#14110B", "foreground": "#EDE5D0", "cursor": "#D6AF5C", "selection": "#3A3122", "black": "#14110B", "red": "#E7614E", "green": "#66C07B", "yellow": "#E7A445", "blue": "#5B8DD6", "magenta": "#C08AD0", "cyan": "#D6AF5C", "white": "#EDE5D0", "brightBlack": "#7C7259", "brightRed": "#F07A68", "brightGreen": "#7FD192", "brightYellow": "#F0B860", "brightBlue": "#7AA6E6", "brightMagenta": "#D3A2E0", "brightCyan": "#EDCB79", "brightWhite": "#FFFFFF" }

Hide
Type `alias aegis="node '$(pwd)/dist/cli.js'" && export HOME=$(mktemp -d) && mkdir -p /tmp/acme-api && cd /tmp/acme-api && PS1='\[\e[38;5;245m\]~/acme-api\[\e[0m\] $ ' && clear`
Enter
Sleep 500ms
Show

Sleep 600ms
Type "aegis demo"
Sleep 400ms
Enter
Sleep 1800ms
Type "fix the flaky login test"
Sleep 500ms
Enter
Sleep 3600ms
Screenshot "/tmp/aegis-shot-plan.png"
Sleep 3200ms
Enter
Sleep 2400ms
Enter
Sleep 8500ms
Screenshot "/tmp/aegis-shot-halt.png"
Type "now fix signup.test.ts too"
Sleep 400ms
Enter
Sleep 2000ms
Type "/budget 1"
Sleep 400ms
Enter
Sleep 1200ms
Type "now fix signup.test.ts too"
Sleep 400ms
Enter
Sleep 4500ms
Screenshot "/tmp/aegis-shot-end.png"
Ctrl+C
Sleep 2500ms
