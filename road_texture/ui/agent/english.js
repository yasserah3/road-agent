// Brain · base English. The everyday words the spelling corrector must know so it never "corrects" a right
// word into a program word ("big" is not a typo for "bin"). Learned words from the daily training text are
// added to the same vocabulary on top of these (phase 2).
export const COMMON_ENGLISH = (`
about above across act action actually add added adding after afternoon again against age ago agree ahead air all allow almost alone along already also although always
am among amount and angle angry animal another answer any anyone anything anyway anywhere apart appear apple area arm around arrive art as ask at attach attention
available average away awful baby back background bad badly bag balance ball band bank bar base basic be beach bean bear beautiful because become bed been before
began begin behind being believe bell belong below belt bend best better between beyond big bigger biggest bird birth bit bite black blade blank blend block blood blow
blue board boat body boil bone book border boring born both bottle bottom bound box boy brain branch brand bread break breath bridge brief bright bring broad broken
brother brown brush build building burn bus business busy but button buy by cake call calm came camera can cannot cap capital car card care careful carry case cat
catch cause ceiling cell center central century certain chain chair chance change channel character charge cheap check chicken chief child choice choose church circle
city class clean clear clever climb clock close closed cloth clothes cloud club coast coat code coffee cold collect college colour color column come comfortable common
company compare complete computer condition consider contain content continue control cook cool copy corner correct cost could count country couple course cover
crack crazy cream create crowd cry cup current curve custom cut cycle daily damage dance danger dark date daughter day dead deal dear decide deep degree depend
describe desert design desk detail develop die difference different difficult dinner direct direction dirt dirty discover dish distance divide do doctor dog dollar
door dot double down draw dream dress drink drive drop dry during dust duty each ear early earth east easy eat edge effect egg eight either electric else empty end
enemy energy engine enjoy enough enter entire equal error even evening event ever every everyone everything exact example except exciting exercise exist expect
experience explain extra eye face fact fair fall false family famous far farm fast fat father favorite fear feel feeling feet fell felt few field fight figure fill
film final find fine finger finish fire firm first fish fit five fix flag flat floor flow flower fly follow food foot for force forest forget form forward four free
fresh friend from front fruit full fun funny future game garden gas gate gather gave general gentle get gift girl give glad glass go goal gold golden gone good got
grand grass gray great green grey ground group grow guess guide gun hair half hall hand handle hang happen happy hard has hat have he head health hear heart heat
heavy height held hello help her here high hill him his history hit hold hole home hope horse hot hotel hour house how however huge human hundred hungry hurry hurt
husband ice idea if image imagine important in inch include indeed inside instead interest into iron is island issue it item its job join joke journey joy judge
juice jump just keep key kick kid kill kind king kiss kitchen knee knife know known lady lake land language large last late laugh law lay lead leaf learn least leave
left leg less let letter level lie life lift light like line lion lip list listen little live long look lose lost lot loud love low lower luck lunch machine made main
make male man many map mark market matter may maybe meal mean measure meat meet member memory men middle might mile milk mind minute miss mistake mix model modern
moment money month moon more morning most mother motion mountain mouth move much music must my name narrow nation natural nature near nearly neck need never new news
next nice night nine no noise none normal north nose not note nothing notice now number object ocean of off offer office often oil old on once one only open order
other our out outside over own page pain paint pair paper parent park part party pass past path pay peace people perfect perhaps period person pick picture piece
place plain plan plane plant plate play please pocket point pole poor popular position possible pound power present pretty price print private probably problem
produce program promise proper protect proud prove provide pull pure purpose push put quality quarter queen question quick quiet quite race radio rain raise range
rate rather reach read ready real really reason receive record red region remain remember repeat reply report rest result return rich ride right ring rise river
road rock roll roof room root rope rough round row rule run safe said sail salt same sand save saw say scale school science sea seat second section see seed seem
seen self sell send sense sent serve set settle seven several shade shake shall shape share sharp she sheet shine ship shirt shoe shop short should shoulder shout
show side sight sign signal silent silver simple since sing single sir sister sit six size skin sky sleep slip slow small smell smile smoke smooth snow so soft soil
soldier some someone something sometimes son song soon sorry sort sound soup south space speak special speed spend spot spread spring square stage stand star start
state station stay steam steel step stick still stone stop store storm story straight strange street stretch strike strong student study style subject such sudden
sugar suit summer sun sunny supply support sure surface surprise sweet swim system table tail take talk tall taste teach team tell ten tend term test than thank
that the their them then there these they thick thin thing think third this those though thought thousand three through throw tie tiny tire to today together told
tomorrow tone tonight too took tool top total touch toward town track trade train travel tree trip trouble true trust truth try tube turn twelve twenty twice two
type under understand unit until up upon us use usual valley value very view village visit voice wait walk wall want war warm wash watch water wave way we weak
wear weather week weight welcome well went were west wet what wheel when where whether which while white who whole why wide wife wild will win wind window wine
winter wire wise wish with within without woman wonder wood word work world worry would write wrong yard year yellow yes yesterday yet you young your zero
bigger smaller larger taller shorter wider narrower thicker thinner longer deeper higher lower brighter darker warmer cooler colder hotter softer harder sharper
nicer prettier better worse faster slower stronger weaker heavier lighter closer nearer further farther cleaner smoother rougher shinier glossier realistic photorealistic
looks look looking feel style modern classic rustic industrial minimal minimalist luxury cozy cosy elegant natural vibrant moody dramatic cinematic soft harsh subtle
interior exterior architecture architectural material materials texture textures render renders rendering lighting shadows reflections reflection glossy matte metallic
emissive ambient occlusion albedo normal depth roughness metalness specular displacement height bump tile tiles tileable seamless pattern grain noise detail details trace traced tracing nudge nudged nudging
furniture sofa couch armchair stool bench cabinet shelf wardrobe drawer lamp chandelier pendant sconce rug carpet curtain blind cushion pillow vase plant tree palm
balcony terrace facade window windows door doors stair stairs staircase railing column beam roof gutter chimney skylight courtyard lobby corridor hallway bedroom
bathroom kitchen living dining office studio apartment villa tower skyscraper street sidewalk asphalt concrete brick stone marble granite wood oak walnut glass
aluminium aluminum copper brass bronze steel iron chrome plaster terrazzo ceramic porcelain tile leather fabric textile velvet linen cotton wool
sunrise sunset dawn dusk noon midday twilight night evening morning afternoon golden hour blue overcast cloudy sunny foggy rainy snowy hazy
screenshot photo picture image camera lens perspective orthographic frame focus zoom orbit pan tilt angle shot shots view views
selected selection visible hidden everything nothing something anything someone object objects layer layers scene scenes project projects copy copies
please thanks thank sorry okay hello hi hey yes no maybe sure cool great awesome nice perfect love amazing wow oops
`).trim().split(/\s+/);
