<?php

namespace src\service;

use src\adapter\message_gateway\FakeMessageGateway;
use src\adapter\promotion_repository\FakePromotionRepository;
use src\entity\BroadcastMessage;
use src\entity\Promotion;
use src\adapter\user_session\FakeUserSession;
use src\entity\UserRole;

use DateTime;

require_once __DIR__ . "/../../vendor/autoload.php";

class PromotionBroadcastService
{
    private FakePromotionRepository $promotion_repo;
    private FakeMessageGateway $message_gateway;
    private FakeUserSession $session;

    public function __construct(FakeMessageGateway $gateway, FakePromotionRepository $promotion_repo, FakeUserSession $session)
    {
        $this->promotion_repo = $promotion_repo;
        $this->message_gateway = $gateway;
        $this->session = $session;
    }

    public function addPromotion(Promotion $promotion, string $message)
    {
        if ($this->session->getCurrentUser() == null) return;

        if ($this->session->getCurrentUser()->role != UserRole::Admin) return;

        $this->promotion_repo->insert($promotion);

        $this->message_gateway->enqueue_message(new BroadcastMessage($this->message_gateway->count_message() + 1, $message));
    }

    public function deletePromotion(int $id)
    {
        if ($this->session->getCurrentUser() == null) return;

        if ($this->session->getCurrentUser()->role != UserRole::Admin) return;

        $this->promotion_repo->delete($id);
    }

    public function editPromoName(int $id, string $new_name)
    {
        if ($this->session->getCurrentUser() == null) return;
        if ($this->session->getCurrentUser()->role != UserRole::Admin) return;

        $target_promotion = $this->promotion_repo->getById($id);

        $this->promotion_repo->update(new Promotion($new_name, $target_promotion->start_date, $target_promotion->end_date)->withId($id));
    }

    public function editPromoPeriod(int $id, DateTime $start_date, DateTime $end_date)
    {
        if ($this->session->getCurrentUser() == null) return;
        if ($this->session->getCurrentUser()->role != UserRole::Admin) return;

        $target_promotion = $this->promotion_repo->getById($id);

        $this->promotion_repo->update(new Promotion($target_promotion->name, $start_date, $end_date)->withId($id));
    }

    public function sendMessage()
    {
        $this->message_gateway->dequeue_message();
    }
}
