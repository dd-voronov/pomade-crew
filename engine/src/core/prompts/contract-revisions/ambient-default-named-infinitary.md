# The default ambient style is named Crew

People heard the default ambient music's name, Cold sleep, as death, so the captain renamed it Crew.
Settings and the sound button's list show the new name; the style's id stays `cold-sleep`, so a saved pick keeps playing.

What the first mate is now told, in the `ambient-music` action's own description in the catalog `app_state` serves:

- `cold-sleep` is the default style, and the app names it Crew, so the first mate maps a person's "Crew" to that id and calls it Crew in its own words.

The fixed context does not change: the catalog is read through `app_state`.
