-- Road Agent ERT: Customize > Customize User Interface > Category "Road Agent" > "Road Agent ERT"
-- (put it on a toolbar, a menu or a shortcut).
macroScript RoadAgentERT
	category:"Road Agent"
	buttonText:"Road Agent ERT"
	toolTip:"Road Agent ERT: bake light floor by floor for Road Agent"
(
	on execute do python.execute "import RoadAgentERT.ui as ert\nert.show()"
)
