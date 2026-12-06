<?php

namespace App\NativeComponents\Layouts;

use App\NativeComponents\NavigationShell;
use Native\Mobile\Edge\Layouts\Builders\Tab;
use Native\Mobile\Edge\Layouts\Builders\TabBar;
use Native\Mobile\Edge\Layouts\NativeLayout;
use Native\Mobile\Edge\NativeComponent;
use Native\Mobile\Facades\System;
use Native\Mobile\Icon\Icon;

class AppLayout extends NativeLayout
{
    public function tabBar(NativeComponent $screen): ?TabBar
    {
        if (System::isAndroid()) {
            return null;
        }

        $bar = TabBar::make()
            ->hideOnPush(false)
            ->activeColor(theme('on-primary'))
            ->presentation('buff:glass', [
                'selectedColor' => theme('on-primary'),
                'selectedBackgroundColor' => theme('primary'),
                'showsSelection' => ! $screen->settingsOpen,
            ])
            ->edgeBlur('none');

        foreach (NavigationShell::TABS as $id => $tab) {
            $bar->add(Tab::link($tab['label'], $tab['path'], icon: Icon::custom($id))
                ->id($id)->press($id)->active($screen->activeTab === $id));
        }

        return $bar
            ->add(Tab::action('Add', icon: Icon::custom('add'))->id('add')->press('showAdd'))
            ->add(Tab::action('Settings', icon: Icon::custom('settings'))->id('settings')->press('showSettings'));
    }
}
