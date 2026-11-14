<?php

use PHPUnit\Framework\TestCase;
use src\service\PromotionBroadcastService;
use src\adapter\user_session\FakeUserSession;
use src\adapter\promotion_repository\FakePromotionRepository;
use src\adapter\message_gateway\FakeMessageGateway;

use src\entity\UserRole;
use src\entity\User;
use src\entity\Promotion;

require_once __DIR__ . "/../../../vendor/autoload.php";

class PromotionEditingTest extends TestCase
{
    private FakeMessageGateway $message_gateway;
    private FakePromotionRepository $promotion_repo;
    private FakeUserSession $session;

    private PromotionBroadcastService $_service;

    #[Override]
    public function setUp(): void
    {
        $this->message_gateway = new FakeMessageGateway();
        $this->promotion_repo = new FakePromotionRepository();
        $this->session = new FakeUserSession();
        $this->_service = new PromotionBroadcastService($this->message_gateway, $this->promotion_repo, $this->session);

        $this->session->setCurrentUser(new User("achilles", "Password123")->withRole(UserRole::Admin));
    }

    public function testWhenCreatingAndThenChangingThePromoName_ShouldUpdateThePromoName(): void
    {
        $this->_service->addPromotion(
            new Promotion("diskon 50%", new DateTime(), new DateTime()->add(DateInterval::createFromDateString("7 days")))->withId(1),
            "diskon 50%"
        );

        $this->_service->editPromoName(1, "diskon 25%");

        $editedPromo = $this->promotion_repo->getById(1);

        $this->assertSame("diskon 25%", $editedPromo->name);
    }

    public function testWhenCreatingAndThenChangingThePromoPeriod_ShoudlUpdateThePromoPeriod(): void
    {
        $first_period = new DateTime()->add(DateInterval::createFromDateString("7 days"));
        $second_period = new DateTime()->add(DateInterval::createFromDateString("14 days"));

        $this->_service->addPromotion(
            new Promotion("diskon 50%", new DateTime(), $first_period)->withId(1),
            "diskon 50%"
        );

        $this->_service->editPromoPeriod(1, new DateTime(), $second_period);

        $queried_promo = $this->promotion_repo->getById(1);

        $this->assertSame($second_period, $queried_promo->end_date);
    }

    public function testWhenNotLoggedIn_ShouldNotBeAbleToEditPromotion(): void
    {
        $first_period = new DateTime()->add(DateInterval::createFromDateString("7 days"));
        $second_period = new DateTime()->add(DateInterval::createFromDateString("14 days"));

        $this->_service->addPromotion(
            new Promotion("diskon 50%", new DateTime(), $first_period)->withId(1),
            "diskon 50%"
        );
        $this->session->logout();

        $this->_service->editPromoName(1, "diskon 25%");
        $this->_service->editPromoPeriod(1, new DateTime(), $second_period);

        $queried_promo = $this->promotion_repo->getById(1);

        $this->assertSame($first_period, $queried_promo->end_date);
        $this->assertSame("diskon 50%", $queried_promo->name);
    }

    public function testWhenLoggedInAsNonAdminUser_ShouldNotBeAbleToEditPromotion(): void
    {
        $first_period = new DateTime()->add(DateInterval::createFromDateString("7 days"));
        $second_period = new DateTime()->add(DateInterval::createFromDateString("14 days"));

        $this->_service->addPromotion(
            new Promotion("diskon 50%", new DateTime(), $first_period)->withId(1),
            "diskon 50%"
        );
        $this->session->logout();
        $this->session->setCurrentUser(new User("tortoise", "Password123")->withRole(UserRole::Cashier));

        $this->_service->editPromoName(1, "diskon 25%");
        $this->_service->editPromoPeriod(1, new DateTime(), $second_period);

        $queried_promo = $this->promotion_repo->getById(1);

        $this->assertSame($first_period, $queried_promo->end_date);
        $this->assertSame("diskon 50%", $queried_promo->name);
    }
}
