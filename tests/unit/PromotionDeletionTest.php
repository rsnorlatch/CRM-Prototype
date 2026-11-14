<?php

use PHPUnit\Framework\TestCase;

use src\service\PromotionBroadcastService;
use src\entity\Promotion;
use src\adapter\message_gateway\FakeMessageGateway;
use src\adapter\promotion_repository\FakePromotionRepository;
use src\adapter\user_session\FakeUserSession;
use src\entity\User;
use src\entity\UserRole;

require_once __DIR__ . "/../../../vendor/autoload.php";

class PromotionDeletionTest extends TestCase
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
    public function testWhenCreatingAPromotionAndThenDeletingIt_ShouldHaveEmptyPromotionList(): void
    {
        $this->_service->addPromotion(
            new Promotion("diskon 50%", new DateTime(), new DateTime()->add(DateInterval::createFromDateString("7 days")))->withId(1),
            "diskon 50%"
        );

        $this->_service->deletePromotion(1);

        $this->assertCount(0, $this->promotion_repo->getAll());
    }

    public function testWhenNotLoggedIn_ShouldNotBeAbleToDeletePromotion(): void
    {
        $this->_service->addPromotion(
            new Promotion("diskon 50%", new DateTime(), new DateTime()->add(DateInterval::createFromDateString("7 days")))->withId(1),
            "diskon 50%"
        );

        $this->session->logout();

        $this->_service->deletePromotion(1);

        $this->assertCount(1, $this->promotion_repo->getAll());
    }

    public function testWhenLoggedInNotAsAdmin_ShouldNotBeAbleToDeletPromotion(): void
    {
        $this->_service->addPromotion(
            new Promotion("diskon 50%", new DateTime(), new DateTime()->add(DateInterval::createFromDateString("7 days")))->withId(1),
            "diskon 50%"
        );

        $this->session->logout();

        $this->session->setCurrentUser(new User("tortoise", "Password123")->withRole(UserRole::Cashier));

        $this->_service->deletePromotion(1);

        $this->assertCount(1, $this->promotion_repo->getAll());
    }
}
