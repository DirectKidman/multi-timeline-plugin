# Multi Timeline Plugin
Get properties from "Scenarios/{scenario}/Scenes/*" and Generate a svg image of timeline.
We use a 24-hour system.
## Usage

Dinner.md
```markdown
---
characters:
 - Alice
 - Bob
start: "13:00"
end: "13:30"
color: #ffffff
---
```
Execute command "Insert scene timeline(SVG)" and then a SVG image will be generated in the scenario folder.

- Example Output
![](timeline.svg)
