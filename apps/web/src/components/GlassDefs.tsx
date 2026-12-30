/**
 * The light on glass and liquid, defined once for every drawing on the page:
 * pewter for everyone else's money, amber for the visitor's, the glass itself,
 * a falling drop, and the soft shadow under a bowl.
 */
const DEFS = `<linearGradient id="g-pw"><stop offset="0" stop-color="#CBD3CE"/><stop offset=".22" stop-color="#DDE3DF"/><stop offset=".62" stop-color="#B7C1BA"/><stop offset="1" stop-color="#9DA9A2"/></linearGradient><radialGradient id="g-dm" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="#F4F6F4"/><stop offset=".5" stop-color="#D4DBD6"/><stop offset="1" stop-color="#A9B4AD"/></radialGradient><linearGradient id="g-sp"><stop offset="0" stop-color="#AEB9B2"/><stop offset=".35" stop-color="#E3E8E5"/><stop offset=".7" stop-color="#B9C3BC"/><stop offset="1" stop-color="#97A39B"/></linearGradient><linearGradient id="g-pws"><stop offset="0" stop-color="#D5DCD7"/><stop offset=".4" stop-color="#EDF0EE"/><stop offset="1" stop-color="#BFC9C2"/></linearGradient><linearGradient id="g-am"><stop offset="0" stop-color="#E39A20"/><stop offset=".22" stop-color="#F3B048"/><stop offset=".62" stop-color="#DC8B0C"/><stop offset="1" stop-color="#BE7004"/></linearGradient><linearGradient id="g-ams"><stop offset="0" stop-color="#EDA736"/><stop offset=".4" stop-color="#F9CB7C"/><stop offset="1" stop-color="#DF9116"/></linearGradient><linearGradient id="g-gl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset=".5" stop-color="#DCE2DE" stop-opacity=".36"/><stop offset="1" stop-color="#AEB9B2" stop-opacity=".5"/></linearGradient><linearGradient id="g-gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#8E9992" stop-opacity=".16"/></linearGradient><linearGradient id="g-st"><stop offset="0" stop-color="#EDA32F"/><stop offset=".32" stop-color="#F9CB7C"/><stop offset=".6" stop-color="#E0920F"/><stop offset="1" stop-color="#C27405"/></linearGradient><radialGradient id="g-sh"><stop offset="0" stop-color="#1A211E" stop-opacity=".34"/><stop offset=".55" stop-color="#1A211E" stop-opacity=".13"/><stop offset="1" stop-color="#1A211E" stop-opacity="0"/></radialGradient><radialGradient id="g-ca"><stop offset="0" stop-color="#F0A83A" stop-opacity=".5"/><stop offset="1" stop-color="#F0A83A" stop-opacity="0"/></radialGradient>`;

export function GlassDefs() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: "absolute", width: 0, height: 0 }}>
      <defs dangerouslySetInnerHTML={{ __html: DEFS }} />
    </svg>
  );
}
